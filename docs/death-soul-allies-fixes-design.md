# Death and the Soul Library & Crypt Verification Fixes (v0.15.38)

Design note for the engine, compiler, and card-handler fixes discovered during
verification of the remaining Priority T2 *Path of Death and the Soul* library
and crypt cards (wave 338).

## 1. Putrescent Sustenance (`102335`) — no starting-life cap on allies + ash-heap fizzle

- **Printed text:** `"+1 stealth action. [obl] or [tha] Remove an ally in an ash heap from the game to gain 2 blood or to add 2 life to a zombie ally you control. [OBL] or [THA] As above, but for 3 blood or life."`
- **Rules:** Putrescent Sustenance does not print *"not to exceed its starting life"*. Per the VEKN rulebook (Allies, p. 11: *"If the ally gains life in excess of their capacity, it does not drain off"*) and `[ANK 20171109]` (*"His life total can exceed his starting life capacity (it is the case for all allies)"*), `BloodGained` in `src/engine/engine.ts` already allows ally life above `capacityOf(m)`.
- **Fix:** Remove the stale `m.blood >= capacityOf(m)` exclusion in `ashHeapPicks` (`src/cards/effects/compile.ts`) so full-life zombie allies are offered and can exceed their starting life. At resolution (`case "actionRemoveFromAshHeap"`), verify the targeted single ash-heap card (`one`) is still in that seat's ash heap before removing it and applying the blood/life payoff; if it left play/zone mid-action, the action fizzles cleanly without granting blood or life (`[ANK 20210124]`).

## 2. Retainer `"retainer"` tag in play & Heartrender (`102327`)

- **Problem:** `compileRetainerBase` (`src/cards/effects/compile.ts`) and `backfillCentralQueries` (`src/cards/effects/cards.ts`) omitted the `"retainer"` tag from `permanentTags` and `permanentEntry(mode).tags` (whereas equipment cards centrally backfill `"equipment"`). Consequently, 53 of 54 retainers in play lacked `"retainer"` in `p.tags`, making `Heartrender` (`"burn a non-wraith non-zombie ally or retainer"`) and other `p.tags.includes("retainer")` readers blind to real employed retainers.
- **Fix:**
  1. In `compileRetainerBase`, include `"retainer"` in both `permanentTags` and `permanentEntry(mode).tags`.
  2. In `backfillCentralQueries`, backfill `"retainer"` (and `"unique"` when `h.isUnique`) for genuine retainer handlers (`h.isRetainer && !h.isMasterCard`, preserving `Blood Doll` as a Master card in play).
  3. In `heartrender.actionOptions`, skip opposing allies matched by `untargetableBy(victim, ctx.seat, me)`.
  4. In `heartrender.resolveGrantedAction`, guard `ops.burnPermanent(victim)` with `if (ops.controllerOfEntry(victim) !== null)` so a retainer that left play before resolution fizzles without throwing while Heartrender still removes itself from the game as the action's cost (`[ANK 20210124]`, p. 27).

## 3. Freakish Conglomeration (`102324`) — mandatory unlock-effect ordering (`[LSJ 20110121]`)

- **Problem:** `"During your unlock phase, this ally burns 1 life."` ran inside `onControllerUnlock`, before the unlock-phase decision window opened. A 1-life Freakish Conglomeration therefore died before its controller could order an optional unlock effect (such as *Burial Site Hunting Ground* from the same precon) ahead of it, violating rulebook p. 19 / `[LSJ 20110121]`.
- **Fix:**
  1. Move `freakishConglomeration`'s unlock upkeep from `onControllerUnlock` to `automaticUnlockEffects` + `resolveAutomaticUnlockEffect` (matching *Fame* and *Society of Leopold*).
  2. In `src/engine/engine.ts` (`case "PermanentBurned"` and `case "ContestBegan"`), prune any matching entries from `tf.pendingUnlockEffects` whenever a card (or a contested minion and its attached entries) leaves play mid-unlock so no stale mandatory unlock descriptor can linger or block ending the unlock phase.

## 4. Dance of the Dead (`102314`) & Gravebound Drone (`102326`)

- **Dance of the Dead:** Add `burnWhenCountersEmpty: true` to `permanent.statics` so `"If this card has no counters, burn it"` holds even if counters reach 0 outside its own ability, and add `"combat.afterStrikeDamage"` and `"combat.grantAdditionalStrikes"` to `combatGrantForCounter`'s combat windows so no combat impulse window is artificially skipped.
- **Gravebound Drone:** Add `!pending.retainer` to `preventForCopy` (`src/cards/effects/compile.ts`) so damage aimed at a retainer attached to another copy of Gravebound Drone does not open a spurious prevention prompt (`preventDamageFor` applies only to the ally itself).

## 5. Multi-discipline `[obl] or [tha]` variants (`[LSJ 20011204-3]` / `[PIB 20130704]`)

- **Problem:** `Freakish Conglomeration` (`102324`) and `Putrescent Sustenance` (`102335`) used the single-mode shorthand `discipline: ["obl", "tha"]`, causing `requiresDisciplines(mode, variant)` and `costOf` to treat a played `[obl]` copy as also requiring `[tha]` (and vice versa).
- **Fix:** Split both cards' basic and superior modes into explicit `variant: "obl"` (`discipline: "obl"`) and `variant: "tha"` (`discipline: "tha"`) entries, so when played they require only the chosen Discipline (`[LSJ 20011204-3]`) while `requiresDisciplines(null)` still reports both `["obl", "tha"]` in hand, library, and ash heap (`[PIB 20130704]`).
