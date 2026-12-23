# Concordance (100395)

Printed: +1 stealth action. [ser] Ⓓ bleed, excess over 1 ignored. [dai] requires an infernal vampire; put on this vampire: aggravated as normal, +1 strength, -1 stealth. [DAI] adds flight and "during your influence phase, this vampire can burn 1 blood to unlock".

- [ser]: actionStealth 1, bleed bonus 0, capBleed 1 (as Cat Burglary). No strength.
- [dai]/[DAI]: attachSelf (+1 strength, statics stealth -1, treatsAggravatedAsNormalInCombat), mode requiresInfernal. LSJ 20090207: once played it stays if the vampire stops being infernal, so the requirement is checked only at play.
- [DAI]: grantsFlight; new static `influenceUnlockForBlood`: engine raises an optional choice (key influenceUnlock) to the bearer's controller as the influence phase begins, if the bearer is locked, ready, holds the blood.
