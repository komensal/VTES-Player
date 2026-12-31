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
Overruled: rules-judge Opus 2026-12-13 (see v0.14.64 below) — the card IS already in the ash heap. Queued in hard-cases.md.

### v0.14.47 | 3.1056 Kine Resources Contested
judge: kimi
Question: "Allocate 4 points among two or more Methuselahs." May a target receive more points than its remaining pool, and should the engine clamp an ousted seat's resulting negative pool to zero?
Verdict: Confidence: SURE — allocation may exceed the target's pool. The full allocated amount burns; an ousted seat can retain a negative total, which Life Boon explicitly compensates, so do not clamp it.
Citations: LSJ 20020819; RTR 19970630 (Life Boon); Kine Resources Contested printed text.
Test: tests/cards/library-verify-wave-235.test.ts — "LSJ 20020819: allocation may exceed a Methuselah's remaining pool" and "LSJ 20000309: simultaneous ousts award prey VPs, but only survivors gain the six pool".

### v0.14.47 | 3.1501 Protection Racket
judge: kimi
Question: "+1 intercept, with an additional +1 intercept if the acting minion is titled." Is the additional point fixed when the card resolves, or re-evaluated if the acting vampire changes sect and loses/regains its title?
Verdict: Confidence: SURE — it is a live conditional modifier: the extra intercept is lost when the condition stops holding and regained if it holds again during that action.
Citations: ANK 20190416; Protection Racket printed text; MinionSectChanged's sect-compatible title handling.
Test: tests/cards/library-verify-wave-235.test.ts — "ANK 20190416 (8116.101501): the additional intercept is lost and regained as the actor's sect changes".

### v0.14.47 | 3.1321 On the Qui Vive
judge: kimi
Question: May this wake be played after action resolution or while another card is being played, and may it be played in combat or with no action?
Verdict: Confidence: SURE — it is legal after action resolution and in an action's as-a-card-is-played window, but not during combat or with no action. The wake lasts to the end of that action and can enable a later reaction.
Citations: LSJ 20091123; ANK 20210817; rulebook p. 44 wake duration.
Test: tests/cards/library-verify-wave-235.test.ts — "LSJ 20091123: wakes after action resolution and thereby enables a later reaction" and both "ANK 20210817" tests.

### v0.14.47 | 3.1996 Touch of Pain
judge: kimi
Question: "Only usable when a bleed against you is successful" — does an unblocked bleed reduced to zero qualify, despite Touch of Pain not repeating the words "for 1 or more"?
Verdict: Confidence: SURE — no. The rulebook distinguishes the successful unblocked bleed ACTION from the BLEED itself, which is successful only at amount 1 or more; Touch of Pain asks about the bleed.
Citations: rulebook fifth edition pp. 46–47, "Do I get the Edge if I bleed for 0? Is the action successful?" (docs/rules-reference/rulebook-fifth-edition.md lines 2984–2993); Touch of Pain printed text.
Test: tests/cards/library-verify-wave-235.test.ts — "rulebook pp. 46–47: an unblocked bleed reduced to zero is not a successful bleed".

### v0.14.50 | 3.2291 Shadow Sentinel
judge: kimi
Question: Superior says "Usable by a locked vampire. Choose a locked wraith or zombie ally you control. The chosen ally wakes." May both locked and unlocked vampires play this mode, unlike basic's "Only usable by a locked vampire"?
Verdict: Confidence: SURE — yes. Rulebook p. 12 already permits a ready unlocked minion to play a reaction; the superior sentence adds the locked case rather than restricting the ordinary unlocked case. The playing vampire does not wake; only the chosen ally does.
Citations: Shadow Sentinel printed text, card 102294; rulebook fifth edition p. 12, "Reaction cards" (docs/rules-reference/rulebook-fifth-edition.md lines 643–650).
Test: tests/cards/library-verify-wave-238.test.ts — "printed [OBL]: a locked vampire may wake the chosen ally without waking itself" and the unlocked-player controls in "printed [OBL]: wakes either a wraith or a zombie, never an ordinary ally" plus wraith-zombie.test.ts.

### v0.14.51 | 3.2128 Voter Captivation + 3.2271 Amici Noctis (timing only)
judge: kimi
Question: Both cards say "Only usable after resolution of a political action whose referendum passed." Are they played before or after the referendum's effect, and may they be played when an automatic pass gives a zero margin?
Verdict: Confidence: SURE — they are played after the whole referendum effect, so they cannot prevent that effect from ousting the acting Methuselah. They remain playable after an automatic pass; its margin is zero, so the play gains/distributes nothing. This verdict settles timing only, not Amici Noctis's positive-margin allocation question in hard-cases.md.
Citations: G00087 RTR 19951110; LSJ 19980107; PIB 20150105; both cards' printed text.
Test: tests/cards/library-verify-wave-239.test.ts — the RTR 19951110 oust tests and the LSJ 19980107 / PIB 20150105 automatic-pass tests for both cards.

### v0.14.52 | 3.2277 Shadow Cast + 3.1169 Marked Path
judge: kimi
Question: Both cards allow a later burn during an action directed at "the same Methuselah (or same set of Methuselahs)". If the bearer’s controller is in either target set, is that controller part of the comparison? May an original {A,B} match a later {B} when A controls the bearer?
Verdict: Confidence: SURE — remove the bearer’s current controller from both sets, then compare the remaining sets exactly. The ruling’s Marked Path example expressly permits original {A,B} to match later {B}; other external sets still do not match.
Citations: LSJ 20100527, including the thread’s concrete Marked Path answer; both cards’ printed text.
Test: tests/cards/library-verify-wave-240.test.ts — the two "LSJ 20100527" tests for Marked Path and Shadow Cast, each with positive and negative real-action comparisons.

### v0.14.52 | 3.2277 Shadow Cast + 3.1169 Marked Path (after-combat timing)
judge: kimi
Question: G00006 says these modifiers are played after resolution, "after all combats (if any) are handled, but still during the action". May the engine open `action.afterResolution` after a successful rush but before that rush’s combat?
Verdict: Confidence: SURE — no. The ordinary successful rush and any Psyche follow-up must finish before the after-resolution probe, while the action remains on the stack. Queue that rush through `pendingSuccessCombats` rather than opening the window first.
Citations: G00006 PIB 20150915, LSJ 19981028 and ANK 20190425; RTR 20020501 for the follow-up-combat queue.
Test: tests/cards/library-verify-wave-240.test.ts — all six PIB 20150915 / LSJ 19981028 / ANK 20190425 successful-Ambush tests; tests/cards/psyche-post-block-audit.test.ts — "keeps the rush action alive while Psyche queues its follow-up combat".

### v0.14.57 | 3.1353 Parity Shift + 8047.101353
judge: kimi
Question: Parity Shift says to "allocate 3 of their pool among 1 or more other Methuselahs". If the chosen Methuselah has fewer than 3 pool when the referendum passes, do recipients still gain the announced amounts, and how is the shortfall distributed?
Verdict: Confidence: SURE — the chosen Methuselah loses only the pool they still have; the blood bank supplies nothing. The caller distributes that available amount among the original recipients, each receiving between zero and that recipient's original share. Later pool changes do not invalidate the terms, and awarded pool is available before the resulting oust for a Life Boon rescue.
Citations: LSJ 20010606 messages 2, 9, 10 and 13; LSJ 20041004; LSJ 20100527; Parity Shift printed text, card 101353.
Test: tests/cards/library-verify-wave-245.test.ts — "LSJ 20010606 (8047.101353): burns only the remaining pool and offers every bounded redistribution", plus the LSJ 20041004 and LSJ 20100527 scenarios.

### v0.14.58 | 3.1430 Power Structure + 8089.101430
judge: kimi
Question: Power Structure says "During the polling step of a political action, you can lock this card to give each Lasombra you control +1 vote." Is a blood-hunt referendum's polling step sufficient?
Verdict: Confidence: SURE — no. A blood hunt is a referendum but not a political action, so the lock is offered only when the live referendum has the `political` variant.
Citations: ANK 20190606-2; Power Structure printed text, card 101430.
Test: tests/cards/library-verify-wave-246.test.ts — "ANK 20190606-2 (8089.101430): unavailable in a blood hunt, available in political polling".

### v0.14.58 | 3.588 Dreams of the Sphinx + 7460.100588
judge: kimi
Question: How do cards awaiting replacement interact with Dreams of the Sphinx's +2 hand size and its later discard-down? Does "cards that are not replaced count against the hand size" reduce the numeric hand-size value?
Verdict: Confidence: SURE — physical hand cards and pending replacements together occupy hand-size slots, cumulatively with bonuses and penalties, but pending replacements do not change `handSizeOf`. Six physical cards plus one pending replacement fill size 7; Dreams draws exactly two to reach size 9, and expiry discards exactly two back to six physical plus one pending.
Citations: ANK 20180318, especially the full answer's cumulative/examples section; rulebook fifth edition p. 7, "Drawing Cards" (docs/rules-reference/rulebook-fifth-edition.md lines 375–389).
Test: tests/cards/library-verify-wave-246.test.ts — "ANK 20180318 (7460.100588): pending replacements and hand-size changes are cumulative".

### v0.14.62 | 4.29 Larissa Moreira
judge: kimi
Question: Larissa says "During a bleed action, Larissa can discard a card requiring Animalism [ani] to get +1 bleed." May she use that ability after the bleed action has resolved?
Verdict: Confidence: SURE — no. The ability may be used during her bleed action only before action resolution; it must not be offered in the after-resolution window or during a non-bleed action.
Citations: G00117, ANK 20231124 and LSJ 19970718; Larissa Moreira's printed text, card 201553.
Test: tests/cards/library-verify-wave-250.test.ts — "ANK 20231124: the bleed increase is usable only during a bleed and before action resolution" and the corresponding "LSJ 19970718" test.

### v0.14.64 | 3.476 Crypt's Sons
judge: Opus
Question: Is the action card already in the ash heap when Crypt's Sons is used "before block resolution", so that LSJ 20070808-1 applies?
Verdict: Confidence: SURE — yes. The card is burned first, then the block is resolved; if it is not in the ash heap the action cannot be continued.
Citations: rulebook p. 27; G00099 LSJ 20070808-1; Wamukota (201463), same wording with the same ruling.
Test: none yet — queued in hard-cases.md (the cards that show it are stubs).

### v0.14.64 | Talbot's Chainsaw (101931), Gnaeus Aemilius Augustinus (201712)
judge: Opus
Question: Does "3 unpreventable damage" in the unlock phase ignore printed immunity and damage reduction? Is the Chainsaw a melee weapon?
Verdict: Confidence: SURE — no to both. Immunity, reduction and per-effect caps are not prevention and still apply. The card prints "Unique weapon", not "melee weapon".
Citations: G00026 LSJ 20010627, LSJ 20010629, LSJ 20090304-1; LSJ 20100514; printed text.
Test: tests/cards/talbot-chainsaw-unlock.test.ts — "... still applies to unpreventable damage" (4 cases) and "101931 prints \"Unique weapon\", not a melee weapon".

### v0.14.64 | Anu Diptinatpa (200119), Miguel Santo Domingo (200987), Paul Forrest (201102), Toby (201376)
judge: Opus
Question: May "can burn 1 blood to give the acting … +1 bleed" be used from torpor when the card does not say "ready"?
Verdict: Confidence: SURE — yes, a general rule and not one for the named cards only.
Citations: LSJ 20100705 ("If it doesn't require it to be ready, then it can use it when in torpor" — "Correct"); ANK 20220705; rulebook p. 35.
Test: tests/cards/paid-bleed-batch-audit.test.ts — "ANK 20220705 / LSJ 20100705: ... can be used while locked or in torpor".

### v0.14.71 | 3.1736 Shadow Boxing, 3.2352 Go-getter
judge: Opus
Question: If the acting vampire ended the block combat in torpor, may it still play either card ("This vampire burns 1 blood to continue the action as if unblocked")?
Verdict: Confidence: SURE — yes, with 1 blood to burn; they are action modifiers, and neither asks for a ready actor.
Citations: rulebook p. 34 (torpid vampires may play action modifiers during their actions), p. 50 Freak Drive note; G00097 ANK 20210226.
Test: no separate test; the engine already offers after-resolution modifiers to a torpid actor (Freak Drive).

### v0.14.72 | 3.1186 Massassi's Honor
judge: Opus
Question: "Choose a ready unlocked Osebo you control who could take that action, put this card in play, and move any other cards this Osebo played this action from your ash heap to this card. After this action, the chosen Osebo must attempt the same action". Is it mandatory, which cards move, and when may it be played?
Verdict: Confidence: SURE on: it is a mandatory action; the action card moves and is played from the card at normal cost, with the same target; modifiers and earlier combat cards move, cards played after it do not; played while the block would succeed. Three edge points were UNSURE and are in hard-cases.md.
Citations: rulebook pp. 16, 18-19, 27; LSJ 20070808, 20080329, 20080409, 20090715; G00028 LSJ 20021128; G00095.
Test: tests/cards/library-verify-wave-254.test.ts.

### v0.14.73 | 3.2210 Creeping Sabotage
judge: Opus
Question: "+1 stealth action. X is the number of copies of this card you control." Does X count the copy being played?
Verdict: Confidence: SURE — no: only the copies already in play under your control; the first costs 0 blood.
Citations: rulebook fifth edition p. 48 card notes ("The first Creeping Sabotage costs 0 blood"), p. 27.
Test: tests/cards/library-verify-wave-255.test.ts — "the first costs nothing; each copy you already control adds 1".

### v0.14.76 | 3.1986 Toreador Grand Ball
judge: Opus
Question: "Choose two ready Toreador you control, put this card in play, and lock one of the two." May an already locked Toreador be chosen, in either role?
Verdict: Confidence: SURE — yes. "Ready" means in the ready region, not unlocked; locking is an effect, so on a locked vampire it does nothing. The engine already allows it.
Citations: rulebook p. 43 (Ready minion), p. 48 (Anarch Troublemaker, Deflection notes).
Test: tests/cards/library-verify-wave-258.test.ts — "may pick an already locked Toreador in either role (ready is not unlocked)".

### v0.14.76 | 3.2149 Wasserschloss Anif, Austria
judge: Opus
Question: "During your master phase, a Tremere you control can move 1 blood from themselves to this card." May a Tremere in torpor do this?
Verdict: Confidence: SURE — yes. The card asks for a Tremere you control, not a ready one, and this is no action. The ready-only check was removed.
Citations: rulebook p. 34 (Torpor), p. 8, Targeting of Cards; RTR 19960221.
Test: tests/cards/library-verify-wave-258.test.ts — "RTR 19960221: one Tremere a turn, and one in torpor may be it".

### v0.14.77 | 8573.102126 Visit from the Capuchin / 3.1869 Steely Tenacity
judge: Opus
Question: ANK 20200905 says you choose between the Capuchin ("instead burn 1 counter from this card") and Steely Tenacity ("instead you can take this card from your ash heap"); group ruling LSJ 20080723 says a prevented replacement leaves no chance to use the card's text. Which governs?
Verdict: Confidence: SURE — the player chooses; the later ruling names this exact pair.
Citations: ANK 20200905; card texts 101869, 102126; LSJ 20080723 superseded.
Test: tests/cards/library-verify-wave-259.test.ts — "ANK 20200905 (102126): with Visit from the Capuchin, the player chooses".

### v0.14.77 | 3.1963 Theft of Vitae
judge: Opus
Question: Both combatants "Strike, ranged: steal 2 blood or life"; A has 5 of capacity 5, B has 1. What does each end with?
Verdict: Confidence: SURE — A 4, B 2: each steal takes at most what the target had before the strikes, and only the net result can drain off.
Citations: LSJ 20041027 (Nob/Marthe example), ANK 20200123, RTR 20010711.
Test: tests/cards/library-verify-wave-259.test.ts — "ANK 20200123, LSJ 20041027: both steal at once…".

### v0.14.84 | 3.162 / 7132.100162 Biothaumaturgic Experiment
judge: Opus
Question: "Employ an animal retainer from your hand ignoring requirements (pay cost as normal)." May a vampire with no Animalism employ Raven Spy, and at which version?
Verdict: Confidence: SURE — yes, at the basic version; clan requirements are lifted too. UNSURE for [ANI] when the vampire has superior Animalism. Left unticked: hard-cases.md asks the owner.
Citations: LSJ 20100302-1; LSJ 20080803; group G00110; rulebook pp. 7-8 (requirements), p. 16 (Golden Rule).
Test: tests/cards/library-verify-wave-301.test.ts — "7132.100162 LSJ 20080803: …".

### v0.15.03 | 4.95 + 9055.201627 Evan Klein
judge: kimi
Question: "As a minion announces an action directed at Evan, flip a coin; if it is tails, the action fails." May an action by Evan's controller that targets him trigger the flip?
Verdict: Confidence: SURE — no. The cited ruling says directly that a same-controller action targeting him is undirected, so the hook must require both a minion target and actual directedness.
Citations: LSJ 20030214-2; Evan Klein printed text, card 201627.
Test: tests/cards/library-verify-wave-312.test.ts — "LSJ 20030214-2: a same-controller action targeting Evan is undirected and does not flip".

### v0.15.03 | 4.100 Nathaniel Bordruff
judge: kimi
Question: "Nathaniel can enter combat with a locked vampire as a Ⓓ action." If the target unlocks before this entry-granted action resolves unblocked, does combat still begin?
Verdict: Confidence: SURE — no. The action still succeeds, but its effect fizzles; the locked-target requirement is checked again at resolution just as it is for a rush played from hand.
Citations: G00078 ANK 20210124, LSJ 20070411, LSJ 20090514; Nathaniel Bordruff printed text, card 201632.
Test: tests/cards/library-verify-wave-312.test.ts — "ANK 20210124: an unlocked target at resolution fizzles the successful action without combat".

### v0.15.04 | 3.760 + 7589.100760 + 7590.100760 Forced Awakening
judge: kimi
Question: "If they do not block this action, they burn 1 blood before action resolution." If the vampire blocks and Form of Mist then continues the action as unblocked, does that block satisfy Forced Awakening when the card was played before the block, and what if it was played after the block?
Verdict: Confidence: SURE — a successful block made after Forced Awakening is played satisfies it even after the continuation; a block made before the card was played does not. Each registered penalty therefore needs its own post-registration block latch, independent of the action's current `blockedBy` value.
Citations: LSJ 20070417; ANK 20230319; Forced Awakening printed text, card 100760.
Test: tests/cards/library-verify-wave-313.test.ts — "LSJ 20070417: a block AFTER Forced Awakening satisfies it even when Form of Mist continues as unblocked" and "ANK 20230319: a block made BEFORE Forced Awakening was played does not satisfy it after Form of Mist".

### v0.15.04 | 3.1195 Melange
judge: kimi
Question: "During a bleed action against the controller of the attached minion, this reacting vampire can burn this card to get +1 bleed." May any later bleeder controlled by Melange's owner use the ability, or only the vampire who originally played Melange?
Verdict: Confidence: SURE — only the original reacting vampire may burn it, during that vampire's own bleed action against the attached minion's controller. "This reacting vampire" identifies the ability's user; another minion's bleed does not qualify.
Citations: Melange printed text, card 101195; ANK 20180531 and G00117 (ANK 20231124 / LSJ 19970718) settle the burn's pre-resolution bleed window.
Test: tests/cards/library-verify-wave-313.test.ts — "printed: only THIS REACTING VAMPIRE's bleed against the attached controller can burn it" and the two named G00117 timing tests.

### v0.15.11 | 3.294 Cardinal Benediction (same helper: Investiture 101003)
judge: deepseek (Opus rules-judge instructions)
Question: "Choose a Sabbat vampire with capacity 7 or more. Successful referendum means this card is put on the chosen vampire to represent the Sabbat title of cardinal." May a torpid Sabbat vampire of capacity 7+ be chosen, and if the chosen vampire enters torpor during the referendum does the title still land? (Investiture prints "Choose a Sabbat vampire.")
Verdict: Confidence: SURE — yes on both. The card prints no "ready" (unlike the Justicar cards); a torpid vampire is controlled and in play and eligible by default, and torpor does not invalidate the chosen vampire at resolution: the card/title still lands, it just cannot cast votes or contest titles while torpid. Only losing the target from play prevents the landing.
Citations: rulebook fifth edition p. 8 "Targeting of Cards", p. 44 "Target", p. 34 "Torpor", p. 18 "Contested Titles", p. 27 "The Referendum"; Cardinal Benediction 100294 and Investiture 101003 printed text; group G00158 LSJ 20100129 / ANK 20191228.
Test: tests/cards/library-verify-wave-320.test.ts — "printed: terms choose a Sabbat vampire of capacity 7 or more — torpid vampires are legal targets" and "printed: the title still lands on the chosen vampire that entered torpor during the referendum".

### v0.15.29 | 3.2335 Seeds of Terror (torpor targeting)
judge: gemini-helium-xhigh (logged as gemini-carbon-high; a subagent cannot run Carbon) — confirmed by opus 2026-12-20
Question: "[OBF] or [PRE] As above, and choose a vampire. The chosen vampire cannot block this action." Must "choose a vampire" choose a ready vampire only (excluding torpor)?
Verdict: Confidence: SURE — No, vampires in torpor ARE eligible targets by default; "choose a vampire" does not say "ready".
Citations: Seeds of Terror (102338) printed text; rulebook-fifth-edition.md p. 8, p. 34, p. 44.
Test: tests/cards/library-verify-wave-334.test.ts — "superior chooses a ready or torpid vampire (never an ally) and bars it from blocking".

### v0.15.29 | 8670.102328 Hedonism (LSJ 20021121)
judge: gemini-helium-xhigh (logged as gemini-carbon-high; a subagent cannot run Carbon) — confirmed by opus 2026-12-20
Question: While a basic Hedonism combat is already queued, is a second basic Hedonism barred while superior Hedonism remains legal?
Verdict: Confidence: SURE — Yes; another combat-queuing effect (second basic Hedonism, Psyche! superior) cannot be used until the queued combat begins, whereas superior Hedonism queues no combat and remains legal.
Citations: LSJ 20021121, RTR 20020501, usenet-krcg UddkVI7G8iA m11/m13 & 3jVBHRIh7j8.
Test: tests/cards/library-verify-wave-334.test.ts — "LSJ 20021121: blocks a second basic Hedonism while one combat is queued, but allows superior Hedonism".

### v0.15.29 | 8671.102328 Hedonism (LSJ 20090826)
judge: gemini-helium-xhigh (logged as gemini-carbon-high; a subagent cannot run Carbon) — confirmed by opus 2026-12-20
Question: Does ending the action prematurely (Change of Target, Mirror Walk, Obedience, canceled action) cancel a queued Hedonism combat, whereas a normal second block combat does not?
Verdict: Confidence: SURE — Yes; premature action end cancels the queued combat, while a normal second block runs its combat and then the queued Hedonism combat inside the same action.
Citations: LSJ 20090826, ANK 20170918-2, usenet-krcg KTwa1Hf_gHI m2 & onifuBHTSbU.
Test: tests/cards/library-verify-wave-334.test.ts — "LSJ 20090826: ending the action prematurely cancels queued Hedonism combat; normal second block does not".

### v0.15.57 | 7047.201645 Mithras (G6) — toll while in torpor
judge: opus
Question: LSJ 20011022 (group G00107, "Ability active in torpor") lists Mithras G6. Does "Younger vampires must burn 1 blood to attempt to block Mithras" still apply while he is in torpor?
Verdict: Confidence: SURE — Yes. A torpid vampire's only action is leave torpor (undirected, blockable), so a younger blocker still pays; the vote toll cannot be reached because a torpid Mithras cannot call a referendum.
Citations: LSJ 20011022 (G00107); rulebook p. 34 (Torpor), p. 22 (Leave Torpor).
Test: tests/cards/library-verify-wave-352.test.ts — "LSJ 20011022: a younger vampire blocking his leave-torpor action still pays 1 blood".

### v0.15.57 | 6065.200039 Alabástrom (G6) — once-per-turn cap
judge: opus
Question: "If Alabástrom is ready during your turn, you can unlock another ready Gargoyle you control." Is the unlock limited to once per turn?
Verdict: Confidence: SURE — Yes, one per turn per Alabástrom: the "During X, do Y" template allows only one Y per X (rulebook p. 16; LSJ 19970625).
Citations: rulebook fifth edition p. 16 "Wording templates"; general rulings, Terminology [LSJ 19970625].
Test: tests/cards/library-verify-wave-352.test.ts — "one unlock per turn covers every Gargoyle, not just the first one unlocked"; tests/cards/crypt-wave-5.test.ts "Alabástrom".

### v0.15.59 | 7097.201048 Nergal (G5)
judge: opus
Question: "Once each turn, Nergal can reduce the cost of a card he plays by 1 blood." Is auto-applying the reduction acceptable?
Verdict: Yes except LSJ 20091021-2 (b): after losing blood mid-action so only the reduction lets him pay, he chooses whether to use it; declining leaves it unspent (c). Confidence: SURE.
Citations: LSJ 20091021-2 (a)-(d), ANK 20180719-4, rulebook p. 27.
Test: tests/cards/library-verify-wave-354.test.ts (auto-apply parts; the (b) prompt is queued)

### v0.15.59+ | 7097.201048 Nergal (G5) — decline outcome
judge: opus
Question: when a vampire cannot pay the full cost of an action at resolution (Nergal declining the discount), what happens?
Verdict: he pays what he has; the action is successful but has no effect (fizzles); Nergal's once-per-turn use is not spent if even the discount does not let him pay. Confidence: SURE.
Citations: VEKN general rulings, Actions [RTR 20011007]; LSJ 20091021-2; rulebook online Actions.
Test: none yet (engine work queued in hard-cases.md).

### v0.15.71 | 7241.100282 Call the Wild Hunt — replacement draw
judge: opus
Question: [ANI][PRO] "burn X animals from your hand" — are replacements drawn? Engine discarded without drawing.
Verdict: Yes: an effect that removes cards from the hand draws back up to hand size at once (p. 7); the replacements cannot be used as further discards for this X [LSJ 20060215]. Confidence: SURE.
Citations: rulebook p. 7 "Drawing Cards"; LSJ 20060215.
Test: tests/cards/library-verify-wave-364.test.ts — "LSJ 20060215 / LSJ 20060217 / p. 7 …"
Note: other effect-discards passing replace=false (compile.ts ~7460, ~12221; cards.ts ~41544, 49077, 50600, 55350, 55590) may have the same gap — unverified.

### v0.15.79 | 7101.100134 Barrenness
judge: opus
Question: LSJ 20091203 "The burn option can be used if all your vampires with [mal] are in torpor." What does it require? Card prints the burn-option icon.
Verdict: Burn option (rulebook, Advanced rules) is offered in any unlock phase when the controller has no READY vampire with [mal] (none at all, or all torpid; locked still blocks). The "or is a legal target" clause does not block it. Confidence: SURE.
Citations: LSJ 20091203; rulebook burn option passage; rulebook-online.txt:259 (ready region).
Test: tests/cards/library-verify-wave-371.test.ts — "LSJ 20091203: …" (5 tests)
Note: compile.ts default burnOptionDiscardable counts torpid minions; other cards with group ruling LSJ 20091203 (Evil Eye, Deep Cover Agent, Emergency Powers…) may need the same ready-only override — unverified.

### v0.15.85 | 3.179 100179 Blessed Audience
judge: opus
Question: "[aus] Ⓓ Lock X-1 allies or younger vampires controlled by your predator and/or prey." When are the targets chosen, who is it directed at, how many legal targets are needed, may targets be locked/torpid?
Verdict: Targets (and [MEL] capacity gain) are fixed at announcement (p. 25); the action is directed at every Methuselah controlling a chosen minion (blocks clockwise among them); X may be announced only if at least X-1 legal targets exist (Ankha 2015-09-02, Command the Legion); targets need not be ready/unlocked (locked or torpid allowed). Edge case X=1 (locks nobody, undirected) UNSURE — build X>=2 only. Confidence: SURE (X=1 aside).
Citations: rulebook p. 25, p. 8; LSJ 19981117; Ankha 2015-09-02; PIB 20121031; LSJ 20010508; ANK 20170303.
Test: tests/cards/library-verify-wave-378.test.ts (25 tests; X>=2, X-1 targets, directed at chosen minions' controllers, [MEL] gain).

### v0.15.95 | 3.333 Charismatic Aura
judge: opus
Question: "A vampire can play only one Charismatic Aura at basic each round." Does the limit also stop a superior play in the same round?
Verdict: No — Confidence: SURE. Only basic plays count; a superior play is not "at basic". Basic then superior is legal, basic then basic is not.
Citations: printed text (100333); rulebook 5th ed. Disciplines (basic or superior, never both); Golden Rule p. 16; ANK 20200525-2 (cancelled card still counts for its own limit).
Test: not yet built — queued under "Decided — do next" in hard-cases.md.

### v0.16.01 | 3.341 Chill of Oblivion
judge: opus
Question: "[nec] Put this card on a ready vampire." — the acting vampire, or any ready vampire? Is the [NEC] unlock conditional on success?
Verdict: Any ready vampire, chosen at announcement; the action is directed iff the vampire belongs to another Methuselah. The superior's discard-phase unlock is the ACTING vampire's, only on a successful action, and does not depend on the card staying in play.
Citations: LSJ 2004-01-26 (usenet.krcg.org/t/YoF5v8UBwwM, "Yes to all"); LSJ 2006-06-21 (Brinksmanship Q); rulebook p. 25.
Test: tests/cards/library-verify-wave-390.test.ts ("Chill of Oblivion (100341) — the action …")

### v0.16.03 | 3.328 Channeling the Beast
judge: opus
Question: "This strike is at +1 damage." A strength-0 vampire hand strikes (or Sengir Dagger, strength aggravated). Does RTR 19960221 (+damage on a strike that does not deal damage has no effect) stop the +1?
Verdict: No. The ruling is about strikes that print no damage (dodge, Rowan Ring); a hand strike and a strength-based weapon say they deal damage, so +1 adds even at strength 0, and inherits aggravated.
Citations: RTR 19960221 (General Ruling 4), rulebook 5th ed. Strike Effects, G00148 RTR 19970630 / TOM 19960225.
Test: tests/cards/library-verify-wave-392.test.ts — "RTR 19960221 (rules-judge opus SURE): a strength-0 hand strike still SAYS it deals damage, so the +1 applies"

### v0.16.05 | 3.298 Carlton Van Wyk
judge: opus
Question: "During your discard phase, you can burn Carlton to burn a vampire who has committed diablerie since your last turn." Does the burn cost the turn's discard phase action?
Verdict: No — Confidence: SURE. It is a free timed ability; a card that spends a discard phase action says "can use a discard phase action to". Usable before or after the normal discard.
Citations: rulebook "5. Discard Phase" and glossary "Discard Phase Action"; LSJ 20100812 / LSJ 20020904-2 (discard actions vs other "during the discard phase" effects); ANK 20180517; Golden Rule p. 16.
Test: tests/cards/carlton-van-wyk.test.ts — "ANK 20180517 … without spending the discard action", "printed text … still offered after the discard action is spent"

### v0.16.05 | 3.334 Charming Lobby (in-play referendum cost)
judge: opus
Question: When Lobby calls a referendum granted by a card in play (War of Ages: 1 pool), is the grant's cost paid? Only Lobby's stealth?
Verdict: Yes, the cost is paid (SURE); only Lobby's own +1 stealth applies (SURE). Once-each-turn use (Q2) UNSURE — queued under Waiting.
Citations: ANK 20220704 (vekn thread 79890), LSJ 20100819, LSJ 20091021.
Test: tests/cards/library-verify-wave-394.test.ts — "in-play referendum cost"

### v0.16.15 | 3.365 Clotho's Gift
judge: opus
Question: "[TEM] Put this card on this vampire, locked. During your minion phase, this vampire can lock this card and burn 1 blood to unlock." Who unlocks?
Verdict: The bearer unlocks (SURE), as its twin Rutor's Hand [LSJ 20031106 "extra unlock"] with 1 blood added; modes are exclusive; card goes on the acting vampire.
Citations: G00086 (LSJ 20011204-3, PIB 20130704), G00160 (LSJ 20060620), LSJ 20031106, rulebook p. 6, p. 7, p. 17.
Test: tests/cards/library-verify-wave-402.test.ts — "the bearer can lock the card and burn 1 blood to unlock"

### v0.16.24 | 3.385 Communal Haven: Cathedral
judge: opus
Question: "transfer equipment and/or move blood between any two ready Sabbat vampires you control" — how much blood per lock, and may one lock do both?
Verdict: Any amount (1 to all of the giver's blood), and blood and equipment together on one lock (SURE). Engine currently fixes 1 and shuts the other half after one; queued to rebuild in hard-cases.md.
Citations: card text (Golden Rule p. 16); sibling Heidelberg Castle, Germany [ANK 20170804] (excess blood to bank); Spawning Pool / Blood Trade print "1".
Test: not yet built — queued under "Decided — do next".

### v0.16.44 | 3.337 Cheval de Bataille
judge: opus
Question: "Requires a ready titled Sabbat vampire." The caller of the referendum is locked while it is polled. Is the card still offered to that Methuselah?
Verdict: Yes (SURE). "Ready" means in the ready region (not in torpor), not unlocked; only the acting minion plays action modifiers, and it is always locked once the action is announced. The engine already offers it.
Citations: rulebook glossary "Ready minion" / "Ready Region" (lines 2661-2664), p. 13, p. 27 (lines 1558-1565), p. 7 (lines 464-470); RTR 19951110; PIB 20150105 / LSJ 19980107.
Test: tests/cards/library-verify-wave-425.test.ts — "rules-judge (opus) SURE: 'ready' means not in torpor — the locked acting caller qualifies"

### v0.16.46 | 3.544 Din of the Damned
judge: opus
Question: "Reaction cards (and powers) that grant intercept for this action cost an additional blood or life." What does "(and powers)" cover?
Verdict: "Powers" = the Imbued Power card type (reaction icon), not retainer/granted/static abilities (SURE). Surcharge is per card: a reaction that grants intercept (incl. one that grants a burn-for-intercept ability, e.g. Eyes of the Wild) costs +1 once when played. Retainer abilities, printed static intercept: no surcharge. Imbued powers parked with the Imbued change; the always-on Illuminate sub-case needs the owner then.
Citations: card text 100544 (Golden Rule p. 16); rulebook Imbued appendix §3 (rulebook-online-2026-12-20.txt ~l.1456-1472).
Test: tests/cards/library-verify-wave-427.test.ts — "a reaction played under Din really takes the extra blood"

### v0.16.69 | 3.562 Dive into Madness
judge: opus
Question: "[dem] This vampire gets superior Dementation [DEM] until the end of the turn and unlocks. [DEM] Put this card on this vampire. This vampire gets +1 bleed…" — two separate modes, or does the superior include the basic text?
Verdict: Two exclusive modes; the superior text does not say "As above" (SURE). PIB 20130311 only lets a superior vampire pick the [dem] mode.
Citations: rulebook p. 6 (basic or superior, not both); PIB 20130311.
Test: tests/cards/library-verify-wave-447.test.ts — "superior: card on the vampire, +1 bleed; max two copies" and "[dem] mode: needs Dementation…"

### v0.16.92 | 3.666 Eternal Vigilance (+ 3.628 Eluding the Arms of Morpheus)
judge: opus
Question: G00124 ANK 20181122-2 "Can be used by a vampire who is already attempting to block" — what does it mean for "burn 1 blood to unlock and attempt to block" / "this vampire unlocks and attempts to block"?
Verdict: SURE. "Already attempting" is state B (open block attempt, blocker unlocked until success, p. 27); there "unlock" and "attempt" do nothing new, so the card is only legal where a block attempt can START: state A, seat eligible (ANK 20180623), seat has not declined (p. 25), vampire not barred (LSJ 20010714-2). Engine now gates the Eternal Vigilance payunlock offer accordingly; Eluding (locked only) can never be the open blocker.
Citations: G00124 (ANK 20181122-2, LSJ 20010714-2, ANK 20180623); rulebook p. 25, p. 27.
Test: tests/cards/library-verify-wave-471.test.ts — "not offered once the seat has declined to block", "not offered to a bearer already unlocked".

### v0.17.00 | 3.705 Fast Reaction
judge: opus
Question: Window, meaning of "will be lost" (LSJ 19980109 / RTR 20020501) and acting side of Fast Reaction's new combat.
Verdict: Played once the block combat has ended, before the action's "continue as if unblocked" flag is acted on; starting the new combat makes that continuation (and other end-combat-then-after-combat riders) lost, but not unlocks or "resolved later" effects. The ACTING minion is the acting side of the new combat; the reactor is the opposing side; round 1 the acting minion cannot strike (G00093). Not usable while another combat is queued. Confidence: SURE.
Citations: RTR 20020501, LSJ 19980109, LSJ 20001126, LSJ 19970814-2; rulebook p. 29, p. 40.
Test: tests/cards/library-verify-wave-478.test.ts — Fast Reaction tests named by ruling id.

### v0.17.41 | 3.2069 Unholy Penance
judge: opus
Question: "[PRE] Strike: combat ends. [PRE] As above, and put this card on the opposing minion (ranged). The striking vampire gets +1 bleed against this minion's controller." When is the card attached, and whose +1 bleed is it?
Verdict: Confidence: SURE. The +1 bleed is a lasting static of the attached card (not limited), for the specific striking vampire against the Methuselah controlling the bearer, read at bleed time. The card attaches only after combat ends; not if combat continues or a new combat begins. The foe need only be in play, not ready. "(ranged)" marks the strike as ranged; combat-ends works at any range.
Citations: RTR 19970630; G00071 (RTR 20020501, LSJ 19980109).
Test: tests/cards/library-verify-wave-517.test.ts — "Unholy Penance (102072)" block.

### v0.17.41 | 3.910 Hell-for-Leather (levels and limit only; [obt] timing is in hard-cases.md)
judge: opus
Question: "Only one Hell-for-Leather can be played at a given Discipline each combat." Whose copies count, and at what level are the three modes?
Verdict: Confidence: SURE. The limit is table-wide (either combatant), one per Discipline per combat; all three modes are basic.
Citations: card text; G00086 (LSJ 20011204-3, PIB 20130704).
Test: tests/cards/library-verify-wave-517.test.ts — "only one Hell-for-Leather per Discipline each combat, counting BOTH combatants".

### v0.18.20 | 4 201452 Virginie, Prodigy
judge: opus
Question: "During an action, Virginie can burn 1 blood to get +1 bleed." May she use it more than once in the same bleed action?
Verdict: Confidence: SURE. No — once per action; the "During X, do Y" template allows one Y per X for each card.
Citations: rulebook "Wording templates" (rulebook-fifth-edition.md l.746); G00117 (ANK 20231124, LSJ 19970718).
Test: tests/cards/library-verify-wave-549.test.ts — "G00117 (ANK 20231124 / LSJ 19970718): only in a bleed action, before resolution; once per action".

### v0.18.22 | 7304.201248 Saulot, The Wanderer
judge: opus
Question: "During your unlock phase, you can move 2 blood from him to a vampire in play or in your uncontrolled region" — with only 1 blood, may he move 1? And what is "damage Baali inflict" ("Damage Baali inflict on Saulot is reduced to 0")?
Verdict: He moves what he has (up to 2). Damage is a minion's only when it is its strike or an effect that says the minion inflicts it; referendum, event, master, retainer and other environmental damage is not reduced.
Citations: V5 rulebook glossary "Target" (as many counters as possible); online rulebook "Environmental damage"; [RTR 19970630].
Test: tests/cards/library-verify-wave-551.test.ts — "with 1 blood moves 1; with none nothing is offered"; "a Baali's strikes do him no damage; another clan's do".

### v0.18.26 | 6032.201634 Abraham Mellon, 6796.201621 Karl Schrekt
judge: opus
Question: "Abraham can play cards requiring a Tremere as if he were a Tremere" / "Karl can play cards requiring a justicar as if he were a justicar" — do they satisfy the requirement of a master card their Methuselah plays?
Verdict: Confidence: SURE. No. Masters are played by the Methuselah and neither card prints "you" (Mata Hari's does); in-play effects also read the real clan and title.
Citations: printed text 201634, 201621, 200955; rulebook p. 8 (Master Cards); G00073.
Test: tests/cards/library-verify-wave-555.test.ts — "is offered a Tremere card; another Malkavian is not" (minion cards only).

### v0.18.29 | 6653.200611 Huitzilopochtli (G2)
judge: opus
Question: "If Huitzilopochtli is ready during your master phase, you can burn 1 pool to get +1 master phase action." More than once per phase? With no action left?
Verdict: once per master phase; usable with 0 master phase actions left.
Citations: rulebook wording template "During X, do Y" (rulebook-online-2026-12-20.txt l.283), Master Phase section.
Test: tests/cards/library-verify-wave-558.test.ts "burns 1 pool for +1 master phase action, once per master phase"

### v0.18.29 | 6162.200135 Arika (G2)
judge: opus
Question: "For each location he or she controls, your prey burns 1 pool or burns the location." When, and which locations?
Verdict: once per prey unlock phase, ordered by the prey among unlock effects; every location the prey controls, attached ones included, contested ones excluded.
Citations: rulebook Unlock Phase and Contested Cards; ANK 20200629, ANK 20250121.
Test: tests/cards/library-verify-wave-558.test.ts describe "Arika"

### v0.18.32 | 6087.200060 Alonso Petrodon (G5)
judge: opus
Question: "Alonso inflicts 1 unpreventable damage on each anarch controlled by the target of the bleed after bleeding successfully." Do anarchs in torpor take it?
Verdict: yes, every anarch that Methuselah controls; a torpid one mends 1 blood if it has any and is never burned (not aggravated).
Citations: rulebook glossary "Torpor Region" (not ready but still controlled), Damage Resolution and Aggravated Damage.
Test: tests/cards/library-verify-wave-561.test.ts "burns 1 from each anarch the bled Methuselah controls, torpid ones too"
