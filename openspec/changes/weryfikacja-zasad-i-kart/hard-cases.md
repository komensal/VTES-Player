# Hard cases

Items a normal batch could not settle. See `batch-instructions.md` §2 and §4.

- **Waiting for a decision** — a rules question `rules-judge` was UNSURE
  about, a scope question, or missing data. Never "hard to build" — that
  is built (owner 2026-12-07). Batches never touch these. The owner answers by
  writing on the `Decision:` line and moving the entry to "Decided".
- **Decided — do next** — batches take the OLDEST ones here (about 8 items) before
  any ordinary item. The `Decision:` line is the approval.
- **For the rules judge** — rules questions queued by Antigravity batches
  (they have no judge). Cleared by the next Claude batch (`rules-judge`,
  Opus) or by the owner's Gemini Carbon conversation (`/judge-queue`): each
  entry moves to "Decided — do next" (SURE) or "Waiting for a decision"
  (UNSURE).
- **Resolved** — done entries are MOVED to `hard-cases-resolved.md`.

Entry format:

```
### <tasks.md id> <krcg id> | <name>
Question: <the exact question, quoting the card's or rulebook's sentence>
Checked: <what was already checked>
Decision: — | build | do it — no owner decision needed (<why>) | <owner's words>
```

## For the rules judge

## Waiting for a decision

### 3.1186 101186 | Massassi's Honor — built (v0.14.72), three edge points open
Question: "After this action, the chosen Osebo must attempt the same action…". (a) Does the repeat come before OTHER pending mandatory actions (a 0-blood minion's hunt), or does the player pick the order? (b) "Choose a ready unlocked Osebo you control who could take that action": may the blocked Osebo choose itself, if it is unlocked? (c) If the chosen Osebo is locked during the first action and unlocked again before it ends, is the repeat still possible?
Checked: card built and tested (tests/cards/library-verify-wave-254.test.ts, docs/forced-repeat-design.md). rules-judge 2026-12-13 (UNSURE on these three only) suggests, and the code does: (a) player's choice, rulebook p. 19; (b) yes, the text does not exclude it; (c) yes, only the state when the repeat is due counts. To close: confirm, or say what differs, then move to "Decided — do next" and tick 3.1186.
Decision: —

### 4.5 201529 | Alexa Draper (G6) — may she buy a vote while in torpor?
Question: "During the polling step of any referendum, Alexa can discard a card requiring Dominate [dom] to get +1 vote." Should a vampire in torpor be offered this discard (same for Yewon Ong and the other "discard for +1 vote" vampires)? Today the engine offers it, and the bought vote is added.
Checked: everything else on the card is tested and break-checked (tests/cards/library-verify-wave-261.test.ts). Rulebook p. 28 "A minion's votes and ballots can be used only when the minion is ready"; torpor: "cannot cast any votes or ballots (they must abstain)". KRCG group G00027 [LSJ 20011022] "usable in torpor" lists Yewon and Modius but not Alexa (tests/cards/library-verify-wave-248.test.ts pins it for Yewon). rules-judge 2026-12-13 (UNSURE) suggests: NO offer for any vote-buying vampire — the vote cannot be cast, so it only throws a card away; G00027 is a general "card text applies" answer, not about votes. To close: confirm or reject, then move to "Decided — do next" and tick 4.5.
Decision: —

### 3.265 100265 | Bujo — a title/put-in-play chosen card: removed, or in play on a pass?
Question: Bujo: "Choose a political action card in another Methuselah's ash heap, and call the referendum listed on the chosen card … and remove the chosen card from the game." If the chosen card is one that enters play on a successful referendum (Rumors of Gehenna, a Praxis title), does Bujo's unconditional "remove the chosen card from the game" still apply on a pass, or does the card enter play as its own text says?
Checked: card text and rulings 7225-7227 (none addresses this); LSJ 20100527 only settles that Delaying Tactics returns nothing. Built v0.14.85 (tests/cards/library-verify-wave-303.test.ts): the chosen card is removed when the referendum is called, and on a pass the delegated effect puts a title/put-in-play card into play anyway. Suggested answer: confirm that split (removed on fail/cancel, in play on a pass), or exclude such cards from Bujo's choice.
Decision: —

### 3.2248 102251 | Invigorate — may a combat rider be played when no combat can happen?
Question: "[ani] This Anarch gets +1 strength this action." May Invigorate's [ani] (and [pro] aggravated) modes be played on an action that cannot produce combat (e.g. a bleed the prey cannot block, or a hunt)? The spec carries `usable: ["evenIfNotNeeded"]` on the [ani] and [pro] modes (not on [dom]), though the engine reads that flag only as a bypass of the p. 26 only-when-needed gate — which the rulebook scopes to stealth and intercept modifiers, and which `effectsLegal` never applied to actorCombatRider effects anyway (the flag was dead data until a gate was invented for it in v0.14.98 and removed again in v0.14.99 on review).
Checked: rulebook p. 26 passage ("Stealth can be added during an action only when needed… Likewise, intercept can be added during an action only when needed…") — no mention of strength or combat riders; `npm run rules:lookup -- "Invigorate"` prints only the multi-discipline group ruling (LSJ 20011204-3 / PIB 20130704), nothing on futile riders. Everything else on the card is tested and break-checked (tests/cards/library-verify-wave-309.test.ts, tests/cards/actor-riders.test.ts). Suggested answer: YES, riders are legal whenever their other conditions hold — the p. 26 needed-gate is stealth/intercept-scoped by its own text — so delete the dead `evenIfNotNeeded` flags from the [ani]/[pro] modes in the spec and re-tick 3.2248. (If the answer is NO instead, the v0.14.98 effectsLegal gate returns and the flags stay.)
Decision: —

## Imbued expansion — parked for its own change

Owner decision 2026-12-07: Imbued (and conviction) are IN SCOPE and must be
fully playable per the rules, whatever engine changes that needs. That is
a separate OpenSpec change. Verify batches NEVER take these entries.

### 3.198 + 3.248 + 3.612 | Blood Cult Awareness Network, Break the Code, Edge Explosion — IMBUED-only cards, supported but EMPTY
Question: BCAN: "Requires a ready imbued in play. Whenever there are any ready imbued in play, any action to put a vampire or ghoul in play or to add counters to an uncontrolled vampire gets -1 stealth and costs an additional blood or life." Break the Code: "Imbued get -1 intercept when attempting to block monsters. A ready monster can enter combat with an imbued as a Ⓓ action." Edge Explosion: "Each imbued can have (and use) one power card for which he or she doesn't meet the requirements. An imbued who performs a successful action may gain 1 conviction from his or her ash heap…" Imbued and conviction are out of scope (CLAUDE.md), so these can never do anything in this pool, yet supported.json lists them with empty handlers. Remove them from supported, or build them?
Checked: card-checker 2026-12-07; handlers cards.ts ~37875 / 37897 / 37941 empty; rulings LSJ 20060414, ANK 20240118-2 (BCAN) only.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.
Progress (batch v0.14.95, wave-308): Feast of the Soul's Secrets ruling 8656.102248 ("Is affected by Blood Cult Awareness Network, when choosing a younger vampire in your uncontrolled region" [LSJ 20060414] [ANK 20240118-2]) belongs to THIS card: BCAN's spec is still empty (cards.ts ~38048, modes basic effects []), so Feast's uncontrolled-rider choice cannot be exercised against it. 8656 stays unticked until BCAN is built here; Feast 3.2245 + 8655 verified in wave-308 (declared-target timing included). Test file carries the not-applicable comment naming 8656.102248.

### 3.110 100110 | Augur — IMBUED card, spec only carries +1 stealth, yet supported
Question: Printed: "+1 stealth action. Look at the hands of your predator and prey and at the top three cards of your library. This acting imbued unlocks at the end of the action." Imbued are out of scope (CLAUDE.md) so the card can never be played in this pool, and the look-at-hands/top-three clauses need a reveal prompt that does not exist. Remove it from supported, or build the reveal prompt?
Checked: card-checker 2026-12-07: handler cards.ts:34341 mode viz actionStealth 1 only; no tests.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

### 3.1115 101115 | Living Wood Staff — in the pool but EMPTY
Question: The entry is whole-but-empty and `supported: true`: no weapon
profile, no strength damage, no "Imbued inflict +X", no Cleave exemption,
no cost X. Printed: "Unique melee weapon. Strength damage each strike.
Imbued inflict +X damage each strike with this weapon. Using Cleave with
this weapon will not burn this weapon." Imbued are out of scope
(CLAUDE.md), but the card is in the pool. Remove it from the pool, or
build it (the Imbued clause would be inert)?
Checked: rulings ANK 20180719-3 (equip from minion), LSJ 20030502 (X can
be zero). (batch v0.13.21)
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

### 3.67 100067 | Angel of Berlin — spec is EMPTY (`usable: []`, no effects) yet supported
Question: Printed: "Master: out-of-turn. Requires a ready imbued. Unlock an imbued, or equip a ready imbued you control with an equipment from your hand (requirements must be met; pay cost as normal). Not usable during combat." Imbued are out of scope, so the card can never do anything in this pool. Remove it from supported.json / implementedIds (scope call), or build it?
Checked: card-checker v0.13.96: no handler, no tests; rulings LSJ 20060410, group G00131.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

## Decided — do next

### 8670.102328 | Hedonism — the LSJ 20021121 test's Psyche! check needs a positive control
Question: none (test gap found in review of v0.15.29). In `tests/cards/library-verify-wave-334.test.ts` ("LSJ 20021121: blocks a second basic Hedonism…", ~l.500–502) the assertion that superior Psyche! is NOT offered while a Hedonism combat is queued may pass for the wrong reason: superior Psyche! is offered in `combat.press` only once an end-of-combat press stands (`src/cards/effects/compile.ts` ~5341–5346), and the test reads Alice's first press decision.
Checked: rules-judge (Opus) 2026-12-20 upheld the verdict itself (SURE; Psyche! 101507 prints "Not usable if there is already a combat queued").
Decision: do it — no owner decision needed (test-only): add the same fixture without the queued combat where superior Psyche! IS offered at that decision; if it is not offered there, move the assertion to the decision where it is. Item stays ticked unless the control fails.

### 3.2325 102328 | Hedonism — may it be played after another effect has already forced the block attempt to fail?
Question: Hedonism (102328) says: "Only usable by a ready unlocked vampire other than the acting minion if a minion attempts to block. [for] or [pre] That attempt fails and the blocking minion cannot attempt to block this action again..." After another effect has already forced that block attempt to fail (e.g. `Elder Impersonation`), may Hedonism still be played on that same attempt?
Checked: `ba.cancelled` is guarded in `src/cards/effects/compile.ts:8121-8133` (v0.15.29); `ba.forceFail` is not. rules-judge (Opus, 2026-12-20, UNSURE) suggested NO, by analogy with LSJ 20041022 (gqhND6kd2wE).
Decision: owner 2026-12-20: NO — not playable once the attempt's failure is already set. Guard `ba.forceFail` like `ba.cancelled`, test both directions (forced-fail attempt: not offered; ordinary attempt: offered), then tick 3.2325 together with its Path-icon entry once that one is decided.

### Paths of Enlightenment — the basic rule (joining a Path, Sabbat-only benefits)
Question: none — official text. VEKN rulebook online, "Paths of Enlightenment" (`docs/rules-reference/vekn/rulebook-online-2026-12-20.html`; Black Chantry "New Sabbat rules, terms and errata", 2025-06-12): only Sabbat vampires can follow one of four Paths (Caine, Cathari, Death and the Soul, Power and the Inner Voice); a vampire follows only one Path, and following a new one replaces the old; "A vampire must be Sabbat to receive the benefits of the above Paths"; a Sabbat vampire that changes sect loses the benefit until it is Sabbat again; "Some vampires have a Path already printed on them"; "During your influence phase, each of your Sabbat vampires not following a Path can burn 1 blood to follow a Sabbat Path"; following a Path does not change clan or clan-card requirements.
Checked (Claude 2026-12-20): `MinionState.path` exists and is read from the printed crypt record (docs/path-cards-design.md); `grep` finds no influence-phase "follow a Path" option and no Sabbat-only gate on Path benefits.
Decision: do it — build (owner 2026-12-20 asked for the Path rules from the official source; a new influence-phase option plus a sect gate on every Path reader): write `docs/paths-of-enlightenment-design.md`, then (1) influence-phase option per own ready-or-torpid? Sabbat vampire with no Path: burn 1 blood, choose one of the four Paths (check whether a torpid vampire may — the text says "each of your Sabbat vampires"); (2) every Path read (`MinionState.path` filters, `requiresPaths`, hunting grounds, Path cards) counts a Path only while the vampire is Sabbat; (3) AI/legal-move coverage, fuzz; (4) tests with negative space (non-Sabbat, already on a Path, 0 blood, opponent's vampire).

### V5 Sabbat printed Path icons on library cards — 3.2308 102311, 3.2310 102313, 3.2320 102323, 3.2322 102325, 3.2325 102328, 3.2335 102338, 3.2338 102341, 3.2339 102342, 3.2340 102343
Question: Do V5 Sabbat library cards with a printed Path icon require controlling a ready vampire on that Path (Master) / the playing vampire — including the non-acting vampire on `byOtherUnlockedVampire` cards — being on that Path (Minion), and how do Path icons apply to ally/retainer/equipment actions recruited/employed by a vampire? (`Sakura, The Merciless (G6)` 201771 prints: "requiring the Path of Death and the Soul".) Affected batch cards: 3.2308 102311 Burial Site Hunting Ground, 3.2310 102313 Cursed Abattoir, 3.2320 102323 Forward Momentum, 3.2322 102325 Gifts From Hereafter, 3.2325 102328 Hedonism, 3.2335 102338 Seeds of Terror, 3.2338 102341 Subversion, 3.2339 102342 Swift Cover, 3.2340 102343 Terrifying Visage (37 library cards total carry a top-level `path` field in `data/vtes-raw.json`).
Checked: All 9 batch cards' printed text, rulings, and fixes are verified and break-checked in `tests/cards/library-verify-wave-334.test.ts`. `src/cards/effects/cards.ts:56517-56521` exposes `requiresPaths: () => [card.path!]` (queried only by Sakura-style unlock conditions at `compile.ts:20141`, not enforced as a play-legality gate). The local V5 rulebook (`docs/rules-reference/rulebook-fifth-edition.md` / PDF CreationDate 2024-02-27) predates V5 Sabbat, and `vtes-rulings/`/`usenet-krcg/` contain no Path-icon legality ruling. `rules-judge` (labelled Gemini Carbon High but actually ran on Gemini Helium Extra High, 2026-12-20, UNSURE) suggests: YES — enforce like clan icons per rulebook p. 7/8/10, `TOM 19960226`, `LSJ 19990425`, across all 37 Path-icon library cards (Master requires controlling a ready vampire on that Path; Minion requires the playing vampire — including the non-acting vampire on `byOtherUnlockedVampire` cards — on that Path).
Source found 2026-12-20 (Claude): the current VEKN rulebook online (`docs/rules-reference/vekn/rulebook-online-2026-12-20.html`, section "Paths of Enlightenment", from Black Chantry 2025-06-12) defines Paths but does NOT say in words that a Path icon is a play requirement. Its "Requirements for Playing Cards" says the attribute-bar symbols give "the clan, or Discipline (if any) required to play the card". rules-judge (Opus) 2026-12-20: UNSURE, suggests YES (like a clan icon). Owner to decide.
Decision: owner 2026-12-20: YES — a Path icon is a play requirement like a clan icon (minion card: the playing vampire; master card: a ready vampire you control). It is met by the vampire's CURRENT Path, printed or joined during the game (the icon is on the library card, not the vampire): a vampire that joined Cathari may play Cathari cards from then on. Build after the "Paths of Enlightenment — the basic rule" entry (it supplies joining and the Sabbat-only benefit rule; whether a non-Sabbat vampire on a Path meets the requirement follows that rule — rules-judge to confirm while building). Then re-run the 9 cards' tests, add requirement tests (on Path / other Path / no Path / joined Path), tick the 9 items and 3.2325 (with its Hedonism decision).

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
