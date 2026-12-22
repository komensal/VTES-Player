# A mandatory bleed performed by a card (Spirit Marionette loan)

Ruling: "The mandatory bleed can be performed by playing a card (eg. Computer
Hacking)" [LSJ 20021121-2].

Before v0.15.63 the mandatory-bleed branch of `ordinaryMinionPhaseOptions`
(engine.ts) offered only `bleed:<minion>`. Now it also offers every `playCard`
option, by that minion, whose mode prints an enhanced bleed (`actionBleed`),
read through the handler hook `bleedActionMode(mode, variant)` (handlers.ts,
set in compile.ts from the spec). Playing such a card announces a bleed
(`noteBleed`), which spends the obligation like the basic bleed.

Scope: loan obligations only (`mustBleedOnLoan`). Elen Kamjian's crypt bleed is
discharged only by her basic bleed [ANK 20211009-2], so it is excluded.

Tests: tests/cards/library-verify-wave-358.test.ts (LSJ 20021121-2, LSJ 20030219,
RTR 20020501 with a real cancel).
