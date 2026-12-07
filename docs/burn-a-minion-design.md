# "This vampire burns a minion" (v0.13.62, wave 167)

Cards: **Taking the Skin: Minion** (101928), **Predator's Transformation**
superior (101479). Decided hard case; owner approval is the `Decision:`
line in `openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md`.

## 1. What the rules say

- In combat the opponent is **always** considered to have burned the minion
  [LSJ 20090922]. Outside combat only a **directed action** aimed at that
  minion counts.
- A burn by a referendum, or as a **side-effect** of the action (Blood
  Brother Ambush leaving at combat end, War Ghoul, Brigitte's last life,
  Kamiri's ability), is NOT the acting minion burning it [RTR 19960124,
  LSJ 20090922, ANK 20181022, ANK 20220916].
- Predator's Transformation additionally needs the victim to be controlled
  by the player's **prey**; a vampire may play only one at superior each
  action.

## 2. The model

`burnMinionNow` calls `creditBurn(victim)` (engine.ts) and records a
`BurnRecord { burner, victim, victimController }` on the **combat frame**
(`cf.burns`) when a combat is live and the victim is a combatant, else on
the **action frame** (`af.burns`) when the action is directed at that
minion. Referendum frames credit nobody. `burnMinion(id, "sideEffect")`
skips the credit (used for the `burnAtCombatEnd` sweep).

Usable rules (spec.ts), asked per minion by `burnRulesHold` (compile.ts):
`afterBurningMinion`, `afterBurningPreyMinion`, `onlyIfNoSkin`,
`oncePerActionByVampireAtSuperior`.

Windows: a mode carrying a burn rule and not `afterResolutionByActor` is a
**combat mode at `combat.endOfRound`** (`combatWindowFor`; a combat a burn
ended prematurely still reaches End of Round, round-end-design.md §0); the
`afterResolutionByActor` twin is the **action-modifier** half, offered in
`action.afterResolution`. One card, two modes per print.

## 3. Taking the Skin's pieces

- Skin attach + unlock: `afterResolutionAttach` + `unlockActor` (action),
  `attachInCombat{to:self, when:endOfRound, unlockSelf}` (combat).
- "+1 bleed": statics `bleed`; "+1 stealth when bleeding": new static
  `bleedStealth` (bearer's own bleed, derived.ts `currentStealth`).
- "Bleed an additional time": static `extraBleed` plus
  `PermanentInPlay.extraBleedSpent`; every "has this minion bled" gate now
  reads `bleedSpent(m)` and every announcement calls `noteBleed(m)`
  (derived.ts).
- "Burn during your discard phase": static `burnAtDiscardPhase`, swept as
  the discard phase opens.
- "Only one skin": rule `onlyIfNoSkin` (tag `skin`, shared with Taking the
  Skin: Vulture).

## 4. Found on the way

Predator's Transformation's basic mode lacked "only usable as the action is
announced, even if stealth is not yet needed" — it was playable at any time.
Fixed (`onlyAsAnnounced`, `evenIfNotNeeded`).

## 5. Not covered here

Diablerie as the burning action (TtS "before the Blood Hunt", RTR 19991206),
and the rulings that need cards still stubbed in the pool (Brick Laying, Jar
the Soul, Consignment to Duat, Cryptic Mission, Horseshoes). They are filed
in hard-cases.md.
