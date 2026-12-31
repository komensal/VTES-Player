# Tier-0 crypt abilities, third batch

## §1 Helena (G3): a wake limited to Auspex

"If Helena is locked and ready, she can burn a blood to be able to attempt to
block and/or play reaction cards that require Auspex [aus] as if unlocked for
the remainder of the action."

A wake (`awake`) plus `wakeLimit: "aus"` on the minion. Blocking reads `awake`
and is not narrowed. Card plays and abilities are narrowed in one place
(`withWakeLimit`, around `handlerOptions` and `abilityOptionsFor`): the list is
built awake and asleep, and of the wake's extras only plays requiring Auspex
stay. Wake cards and locked-usable cards are in both lists, so they stay.
A full wake removes the limit. It ends with the action, like any wake.

All wakes now go through `ops.wakeMinion`, so Burden the Mind ("using an effect
… to allow this minion to block as if unlocked costs an additional pool") is
charged for wakes too, not only for unlock effects.

## §2 Tryphosa (G4): a clan toll on bleeds

`clanBleedToll` on the bearer, read while she is ready, for every Methuselah's
Malkavians (her own too; Malkavian antitribu is another clan). +1 stealth is
derived in `currentStealth`. The blood is part of the action's cost, so it is
paid at resolution and only on success [PIB 20121031]; the bleed gates ask for
it (`bleedAnnounceTax(m, target, state)`), and an unpayable cost makes the
action fizzle [RTR 20011007].

## §3 Others

- Khalu: an as-played ability (`abilityInAsPlayed`), refunding the cost.
- Ira Rivers: `onBearerCardFrame`, fired once the card is pending, asks
  whether to draw; then the usual discard down.
- Alonso Petrodon: `onBleedSuccess`; every anarch the target controls, torpid
  ones included (rules-judge 2026-12-31).
- Orlando Oriundus: `doublesOwnVampireVotes`, read by the vote multiplier; a
  printed multiplier is not offered on those vampires.
