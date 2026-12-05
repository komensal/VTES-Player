# Library cards added in bulk: audit list

Commit `450f606` added 1389 library specs at once. None of them
counts as verified. Printed text is `data/vtes-raw.json`.

| Class | Cards | Meaning |
|---|---|---|
| empty | 246 | the spec has no effect at all |
| shell | 16 | goes into play and does nothing else |
| has-content | 1086 | has some effect; most samples compared with the text were incomplete or wrong, a few (some marked `naprawione` in `cards.ts`) match |
| bespoke | 41 | hand-written handler, not yet compared |

Status column: empty until a card has been fixed and has a scenario test
or has been compared with its text and found correct.

| ID | Card | Type | Class | Spec effects | Status |
|---|---|---|---|---|---|
| 100002 | 419 Operation | Action | bespoke | actionStealth, putInPlayOnSuccess |  |
| 100004 | Abactor | Action | has-content | actionStealth, actionHunt |  |
| 100007 | Abjure | Power | has-content | maneuver |  |
| 100008 | Ablative Skin | Action | bespoke | actionStealth, attachSelf, actionStealth, attachSelf |  |
| 100009 | Abombwe | Master | has-content |  |  |
| 100010 | Abomination | Action | bespoke | actionStealth |  |
| 100011 | Absimiliard's Army | Event | bespoke |  |  |
| 100014 | Abyssal Hunter | Ally | bespoke |  |  |
| 100017 | Achilles' Heel | Master | has-content | modifyBleed |  |
| 100019 | Acquired Ventrue Assets | Master | has-content |  |  |
| 100022 | Adhocracy | Action Modifier | fixed | modifyBleed, modifyVotes, actorCombatRider | fixed (0.12.12) |
| 100023 | The Admonitions | Master | empty |  |  |
| 100024 | Agate Talisman | Equipment | fixed |  | fixed (0.12.13) |
| 100026 | Aggressive Tactics | Master | bespoke |  |  |
| 100028 | Ahrimane Protectorate | Action | bespoke | actionStealth, putInPlayOnSuccess, unlockAfterResolution |  |
| 100030 | The Ailing Spirit | Action | has-content | actionBleed, actionBleed, modifyFilteredIntercept, actionStealth, takeControlOfMinion |  |
| 100034 | Akunanse Kholo | Action Modifier/Reaction | bespoke |  |  |
| 100035 | Al's Army Apparatus | Master | bespoke |  |  |
| 100036 | Alacrity | Action Modifier | fixed | modifyStealth, modifyStealth, actorCombatRider | fixed (0.12.12) |
| 100038 | Alastor | Political Action | bespoke |  |  |
| 100039 | Alia, God's Messenger | Ally | bespoke |  |  |
| 100041 | Alvusia | Master | bespoke |  |  |
| 100044 | Ambrosius, The Ferryman | Ally | bespoke |  |  |
| 100045 | Ambulance | Equipment | bespoke |  |  |
| 100048 | Amulet of Temporal Perception | Equipment | bespoke |  |  |
| 100051 | Ananasi Vampirephile | Ally | has-content | maneuver, press, actionStealth |  |
| 100053 | Anarch Manifesto, An | Equipment | fixed | modifyStealth, addStrength | fixed (0.12.13) |
| 100057 | Anarch Secession | Action | has-content | actionStealth |  |
| 100060 | Anathema | Political Action | empty |  |  |
| 100061 | Ancestor Spirit | Master | has-content | modifyBleed |  |
| 100062 | Ancestor's Insight | Action Modifier/Reaction | has-content | modifyBleed, modifyBleed |  |
| 100063 | The Ancestor's Talisman | Equipment | fixed | modifyIntercept | fixed (0.12.09) |
| 100067 | Angel of Berlin | Master | empty |  |  |
| 100068 | Anima Gathering | Action | has-content | modifyBleed, actionStealth, putInPlayOnTarget |  |
| 100069 | Animal Magnetism | Action Modifier | fixed | modifyStealth, modifyStealth | fixed (0.12.06) |
| 100071 | The Ankara Citadel, Turkey | Equipment | fixed |  | fixed (0.12.14) |
| 100072 | Anonymous Freight | Action | has-content | actionStealth |  |
| 100073 | Antediluvian Awakening | Master | empty |  |  |
| 100074 | Anthelios, The Red Star | Event | empty |  |  |
| 100075 | Antithesis | Action | has-content | actionStealth |  |
| 100078 | Approximation of Loyalty | Action Modifier | has-content | modifyStealth, blockRestriction |  |
| 100080 | Arcane Appraiser | Ally | has-content | modifyStealth |  |
| 100086 | Argent Baton | Equipment | fixed |  | fixed (0.12.14) |
| 100088 | Armor of Terra | Action | has-content | prevent, actionStealth, prevent, actionStealth |  |
| 100090 | Arms Dealer | Ally | fixed | actionStealth | fixed (0.12.18) |
| 100092 | Army of Apparitions | Reaction | fixed | modifyIntercept | fixed (0.12.08) |
| 100097 | The Art of Memory | Action Modifier | has-content | modifyStealth |  |
| 100098 | The Art of Pain | Master | has-content |  |  |
| 100100 | Art's Traumatic Essence | Action | has-content | actionStealth, actionStealth, actionStealth |  |
| 100102 | As the Crow | Action Modifier | fixed | unlockActor | fixed (0.12.08) |
| 100103 | Asanbonsam Ghoul | Ally | fixed | modifyIntercept | fixed (0.12.16) |
| 100106 | Ashur Tablets | Master | bespoke |  |  |
| 100110 | Augur | Action | has-content | actionStealth |  |
| 100111 | Aura Absorption | Action Modifier/Reaction | fixed | modifyStealth, modifyIntercept, modifyStealth, modifyIntercept | fixed (0.12.06) |
| 100116 | Auto-da-fé | Political Action | empty |  |  |
| 100118 | Aversion | Reaction | fixed | modifyBleed, modifyBleed, modifyBleed | fixed (0.12.12) |
| 100119 | Awe | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 100120 | Aye | Master | has-content |  |  |
| 100122 | Babble | Reaction | fixed | modifyIntercept, modifyIntercept, failBlockAttempt | fixed (0.12.12) |
| 100127 | Baleful Doll | Equipment | empty |  |  |
| 100128 | Baltimore Purge | Action | has-content | actionStealth |  |
| 100129 | Bamba | Action | has-content | actionStealth, putInPlayOnSelf, searchLibraryDiscipline |  |
| 100133 | Banshee Ironwail | Equipment | fixed |  | fixed (0.12.09) |
| 100134 | Barrenness | Action | has-content | actionStealth |  |
| 100140 | Bastille Opera House | Master | empty |  |  |
| 100141 | Battle Frenzy | Master | has-content | additionalStrike, press |  |
| 100142 | Bauble | Action | has-content | actionStealth, searchLibraryEquipment, putInPlayOnTarget |  |
| 100143 | Bay and Howl | Master | has-content | moveBloodFromReadyClanToUncontrolled |  |
| 100144 | Bear-Baiting | Action Modifier | has-content | modifyBleed, prevent |  |
| 100147 | The Becoming | Action | has-content | actionStealth, putInPlayOnSelf, copyClanSect |  |
| 100150 | Belonging Grants Protection | Action | has-content | actionStealth, actionUnlockMinion, actionStealth, bloodBankToUncontrolled |  |
| 100151 | Benefit Performance | Political Action | empty |  |  |
| 100152 | Beretta 9mm | Equipment | fixed |  | fixed (0.12.09) |
| 100154 | Bestial Visage | Master | has-content |  |  |
| 100155 | Bestow Vigor | Action | has-content | actionStealth, putInPlayOnTarget, unlockActor |  |
| 100156 | Betrayer | Master | empty |  |  |
| 100159 | Big Game | Action | has-content | actionEnterCombat |  |
| 100160 | Bima | Ally | has-content |  |  |
| 100161 | Bind the Night-Walker | Reaction | has-content | modifyIntercept |  |
| 100164 | The Black Beast | Combat | has-content | press, addStrength |  |
| 100166 | Black Gloves | Equipment | fixed |  | fixed (0.12.09) |
| 100167 | Black Hand Emissary | Action | has-content | modifyStealth, actionStealth |  |
| 100168 | Black Hand Ritual | Action | has-content | actionStealth, actionUnlockMinion, actionStealth, burnGehennaCard |  |
| 100169 | Black Metamorphosis | Action | has-content | additionalStrike, press, actionStealth, additionalStrike, press, actionStealth, grantPress |  |
| 100170 | Black Spiral Buddy | Ally | fixed | additionalStrike | fixed (0.12.16) |
| 100171 | Black Sunrise | Reaction | fixed | modifyIntercept, modifyIntercept | fixed (0.12.08) |
| 100173 | Blackmail | Action | has-content | actionStealth, lockVampire |  |
| 100176 | Blade of Enoch | Equipment | empty |  |  |
| 100177 | Blanket of Night | Action Modifier | fixed | modifyStealth, modifyStealth, failBlockAttempt | fixed (0.12.06) |
| 100179 | Blessed Audience | Action | has-content | modifyStealth, modifyStealth |  |
| 100181 | Blessed Resilience | Master | has-content | moveFromAshHeapToReadyVampire |  |
| 100182 | Blessing of Chaos | Action | has-content | actionStealth, putInPlayOnSelf |  |
| 100184 | Blessing of the Beast | Master | empty |  |  |
| 100185 | Blessing of the Name | Action | has-content | modifyIntercept, actionStealth |  |
| 100186 | Blessings of the Loa | Master | has-content | modifyBleed |  |
| 100188 | Blind Spot | Master | empty |  |  |
| 100191 | Blithe Acceptance | Action | has-content | modifyStealth, putInPlayOnSelf |  |
| 100193 | Blood Awakening | Action Modifier/Reaction | has-content | modifyIntercept, modifyIntercept, failBlockAttempt |  |
| 100194 | Blood Bond | Action | has-content | actionStealth, blockRestriction, putInPlayOnTarget |  |
| 100196 | Blood Buff | Master | has-content |  |  |
| 100197 | Blood Clots | Action | has-content | actionStealth, moveBloodBankToVampire |  |
| 100198 | Blood Cult Awareness Network | Event | empty |  |  |
| 100204 | Blood of Sandman | Action | has-content | actionStealth, putInPlayOnTarget |  |
| 100206 | Blood of the Sabbat | Action | has-content | actionStealth |  |
| 100207 | Blood Puppy | Master | has-content |  |  |
| 100209 | Blood Shield | Equipment | fixed | prevent | fixed (0.12.14) |
| 100210 | Blood Siege | Political Action | empty |  |  |
| 100213 | Blood Tempering | Action | has-content | prevent, actionStealth, prevent, actionStealth |  |
| 100216 | Blood Turnip | Master | has-content |  |  |
| 100217 | Blood Weakens | Event | empty |  |  |
| 100218 | Bloodbath | Action | has-content | actionStealth |  |
| 100220 | Blooding | Action | has-content | actionStealth |  |
| 100221 | Blooding by the Code | Master | has-content |  |  |
| 100223 | Bloodstone | Equipment | has-content | modifyStealth |  |
| 100224 | Bloodstorm of Chorazin | Reaction | has-content | prevent |  |
| 100225 | Bloodwork | Action | has-content | actionBleed, capBleed, conditionalStealthIfTargetSect |  |
| 100233 | Bomb | Equipment | fixed |  | fixed (0.12.09) |
| 100234 | Bond | Action | has-content | actionStealth |  |
| 100239 | The Book of Going Forth by Night | Equipment | has-content |  |  |
| 100240 | Border Skirmish | Action | has-content | actionStealth |  |
| 100242 | Bounty | Master | has-content | putInPlayWithCounters, payCountersOnTorporBurnDiablerie |  |
| 100245 | Brainwash | Master | has-content | modifyStealth, putInPlayOnTarget, blockTransfers |  |
| 100248 | Break the Code | Event | empty |  |  |
| 100249 | Breath of Thanatos | Action Modifier/Combat | has-content | actionStealth |  |
| 100250 | Breath of the Dragon | Combat | fixed | maneuver | fixed (0.12.04) |
| 100252 | Brick by Brick | Combat | fixed | maneuver, maneuver | fixed (0.12.04) |
| 100253 | Brick Laying | Action | has-content | actionStealth, lockVampire |  |
| 100254 | Brigitte Gebauer | Ally | has-content | modifyBleed |  |
| 100255 | Brinksmanship | Political Action | empty |  |  |
| 100256 | Brother in Arms | Action | has-content | actionStealth |  |
| 100257 | Brother's Blood | Combat | has-content | prevent |  |
| 100258 | Brothers Grimm | Master | empty |  |  |
| 100261 | Brujah Frenzy | Master | has-content | outOfTurnCancelUnblockedAction, enterCombat |  |
| 100262 | Brujah Justicar | Political Action | has-content |  |  |
| 100263 | Brutal Influence | Action | has-content | modifyBleed, actionStealth |  |
| 100265 | Bujo | Action | has-content | modifyStealth |  |
| 100267 | Bundi | Equipment | fixed | prevent | fixed (0.12.14) |
| 100270 | Burning Touch | Action Modifier/Combat | has-content | modifyBleed, modifyBleed |  |
| 100274 | Business Pressure | Action Modifier | has-content | modifyStealth |  |
| 100275 | Cadet | Master | has-content | putInPlayTrifle, makeBlackHand |  |
| 100276 | Caiaphas Smith | Ally | has-content |  |  |
| 100277 | Cairo Int'l Airport | Master | empty |  |  |
| 100278 | The Call | Action | has-content | actionStealth, actionStealth |  |
| 100279 | Call of the Hungry Dead | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 100280 | Call the Great Beast | Action | has-content | prevent, actionStealth |  |
| 100281 | Call the Lamprey | Combat | fixed | maneuver | fixed (0.12.05) |
| 100283 | Camaraderie | Reaction | bespoke | modifyBleed, modifyBleed |  |
| 100286 | Camarilla Vitae Slave | Retainer | shell |  |  |
| 100287 | Camera Phone | Equipment | fixed | modifyBleed | fixed (0.12.13) |
| 100291 | Canopic Jar | Equipment | has-content | modifyIntercept |  |
| 100293 | Car Bomb | Reaction | has-content | modifyIntercept |  |
| 100295 | Cardinal Sin: Failure of Mission | Reaction | has-content | modifyIntercept |  |
| 100296 | Cardinal Sin: Insubordination | Reaction | has-content | modifyIntercept |  |
| 100298 | Carlton Van Wyk | Ally | bespoke |  |  |
| 100299 | Carnivale | Master | has-content | modifyStealth |  |
| 100300 | Carrion Coffin | Action | has-content | modifyStealth, putInPlayOnSelf, unlockForBlood |  |
| 100302 | Carthage Remembered | Master | shell | putInPlayMaster |  |
| 100305 | Cat Burglary | Action | has-content | actionStealth |  |
| 100306 | Catacombs | Equipment | fixed | modifyStealth | fixed (0.12.13) |
| 100310 | Cavalier | Master | has-content |  |  |
| 100313 | Celestial Harmony | Action | has-content | actionStealth, showHandAllButOne, actionStealth, showHandAllButOne |  |
| 100314 | Census Taker | Master | has-content | modifyBleed, modifyIntercept |  |
| 100316 | Chain of Command | Action | has-content | actionStealth |  |
| 100318 | Chair of Hades | Action | has-content | actionStealth, removeFromGameTarget, actionStealth, removeFromGameTarget |  |
| 100319 | Chalice of Kinship | Equipment | fixed | actionStealth | fixed (0.12.13) |
| 100322 | Champion | Power | has-content | maneuver |  |
| 100324 | Changeling | Action Modifier | fixed | modifyBleed, modifyStealth | fixed (0.12.12) |
| 100326 | Chanjelin Ward | Master | bespoke |  |  |
| 100330 | Charge of the Buffalo | Action | has-content | actionEnterCombat, actionEnterCombat, actionEnterCombat |  |
| 100331 | Charigger, The Axe | Retainer | has-content | modifyBleed, modifyStealth |  |
| 100334 | Charming Lobby | Action | bespoke |  |  |
| 100335 | Charnas the Imp | Retainer | has-content | modifyStealth |  |
| 100336 | Cheat the Fates | Action | bespoke | actionBleed, actionBleed, actionBleed, unlockActor |  |
| 100340 | Children of Stone | Action | has-content | actionStealth, searchLibraryGeneric, putInPlayOnTarget, actionStealth, searchLibraryGeneric, putInPlayOnTarget |  |
| 100341 | Chill of Oblivion | Action | has-content | actionStealth, putInPlayOnSelf, convertAggravatedToNormal |  |
| 100343 | Chiram's Hold | Combat | has-content | maneuver |  |
| 100344 | Chiropteran Marauder | Combat | fixed | maneuver, handStrikesAggravatedCombat | fixed (0.12.04) |
| 100345 | Choir | Action | has-content | actionStealth |  |
| 100346 | Chronicle of the Lost Tribe | Action | has-content | actionStealth |  |
| 100347 | Church of the Order of St. Blaise | Master | has-content |  |  |
| 100348 | The Church of Vindicated Faith | Master | empty |  |  |
| 100349 | Circle | Combat | fixed | maneuver, press | fixed (0.12.05) |
| 100350 | Circumspect Revelation | Action Modifier | fixed | actionStealth | fixed (0.12.06) |
| 100351 | City Gangrel Connections | Master | empty |  |  |
| 100352 | Claiming the Body | Action Modifier | has-content | modifyStealth |  |
| 100353 | Clan Impersonation | Action | bespoke | actionStealth, attachSelf |  |
| 100355 | Clandestine Contract | Action | has-content | modifyStealth, actionStealth |  |
| 100357 | Cleansing Ritual | Action | has-content | actionStealth, actionAddBloodToVampire, actionStealth, actionBurnAttachedCard, actionStealth, actionBurnAttachedCard |  |
| 100358 | Cleave | Combat | has-content | maneuver |  |
| 100359 | Clio's Kiss | Action | has-content | actionStealth, contestCard, moveCardFromAshHeap, actionStealth, contestCard, moveCardFromAshHeap |  |
| 100363 | Clockwerx | Combat | has-content | maneuver |  |
| 100365 | Clotho's Gift | Action | has-content | actionStealth, actionStealth |  |
| 100368 | Coagulate Blood | Combat | fixed | maneuver | fixed (0.12.04) |
| 100369 | Coagulated Entity | Action | has-content | prevent |  |
| 100370 | Cobra Fangs | Combat | fixed | maneuver | fixed (0.12.10) |
| 100371 | Code of Milan Suspended | Political Action | empty |  |  |
| 100372 | Code of Samiel | Master | empty |  |  |
| 100373 | Codex of the Damned | Equipment | empty |  |  |
| 100375 | Cold Amber's Hold | Action | has-content | actionStealth |  |
| 100376 | Cold Aura | Combat | fixed | press | fixed (0.12.04) |
| 100377 | Collapse the Arches | Combat | fixed | strikeDamage, press, strikeDamage, strikeDamage, roundDamage | fixed (0.12.05) |
| 100378 | Coma | Combat | fixed | maneuver | fixed (0.12.04) |
| 100380 | Command | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 100381 | Command of the Beast | Action Modifier | fixed | modifyBleed, modifyBleed | fixed (0.12.12) |
| 100383 | Command Performance | Master | has-content | modifyStealth |  |
| 100384 | Command the Legion | Action | has-content | actionStealth, seniorityException |  |
| 100386 | Communal Haven: Temple | Master | has-content | modifyIntercept |  |
| 100387 | Community Justice | Action | has-content | actionStealth |  |
| 100388 | Compel the Spirit | Action | has-content | actionStealth, moveCardFromAshHeap |  |
| 100393 | Concert Tour | Action | has-content | actionStealth |  |
| 100394 | Concoction of Vitality | Equipment | empty |  |  |
| 100395 | Concordance | Action | has-content | addStrength, actionStealth, putInPlayOnSelf, addStrength, actionStealth, putInPlayOnSelf |  |
| 100396 | Condemn the Sins of the Father | Action | has-content | actionStealth |  |
| 100397 | Condemnation: Betrayed | Action | has-content | actionStealth, lockVampire, actionStealth, lockVampire |  |
| 100398 | Condemnation: Doomed | Action | has-content | actionStealth, lockVampire, actionStealth, lockVampire |  |
| 100399 | Condemnation: Languid | Action | has-content | press, actionStealth, press, actionStealth |  |
| 100400 | Condemnation: Mute | Action | has-content | actionStealth, lockVampire, actionStealth, lockVampire |  |
| 100402 | Conductor | Master | empty |  |  |
| 100405 | Confusion | Action Modifier | fixed | modifyBleed, modifyStealth, modifyBleed | fixed (0.12.12) |
| 100406 | Confusion of the Eye | Reaction | has-content | modifyIntercept |  |
| 100407 | Conniver | Master | bespoke |  |  |
| 100412 | Conscripted Statue | Action Modifier | has-content | press |  |
| 100413 | Consecration Rites | Action | has-content | actionStealth |  |
| 100415 | Consignment to Duat | Action | has-content | actionStealth, putInPlayOnTarget, drainBloodLifeEachTurn |  |
| 100417 | Consume the Dead | Action/Reaction | has-content | actionStealth |  |
| 100418 | Contagion | Action | has-content | actionStealth |  |
| 100421 | Convergence | Master | has-content | moveBloodFromReadyClanToUncontrolled |  |
| 100422 | Cooler | Equipment | empty |  |  |
| 100423 | Coordinate Attacks | Combat | has-content | maneuver |  |
| 100424 | Coroner's Contact | Master | empty |  |  |
| 100425 | Corporal Reservoir | Master | has-content | prevent |  |
| 100427 | Corpse Balloon | Retainer | has-content | modifyIntercept, maneuver |  |
| 100429 | Corrupt Construction | Ally | has-content | addStrength |  |
| 100430 | Corruption | Action | has-content | actionStealth |  |
| 100432 | Coterie Tactics | Reaction | has-content | modifyIntercept |  |
| 100433 | Council of Seraphim | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 100434 | Courier | Ally | has-content |  |  |
| 100436 | Covenant of Blood | Action | has-content | actionStealth |  |
| 100437 | Covincraft | Reaction | fixed | modifyIntercept | fixed (0.12.06) |
| 100438 | Cracking the Wall | Master | empty |  |  |
| 100439 | Crawling Chamber | Combat | fixed | maneuver, maneuver, press, maneuver, press, roundDamage | fixed (0.12.05) |
| 100440 | Create Gargoyle | Action | has-content | actionStealth |  |
| 100443 | Creeping Infection | Combat | has-content | modifyBleed |  |
| 100446 | CrimethInc. | Action Modifier | has-content | modifyStealth, modifyStealth, modifyStealth |  |
| 100448 | The Crimson Sentinel | Equipment | fixed |  | fixed (0.12.14) |
| 100449 | The Crocodile Temple | Master | empty |  |  |
| 100450 | Crocodile's Tongue | Action Modifier | has-content | actionStealth |  |
| 100451 | Crusade: Amsterdam | Political Action | has-content | refPutInPlay |  |
| 100452 | Crusade: Aragon | Political Action | empty |  |  |
| 100453 | Crusade: Atlanta | Political Action | has-content | refPutInPlay |  |
| 100454 | Crusade: Barcelona | Political Action | has-content | refPutInPlay |  |
| 100455 | Crusade: Berlin | Political Action | has-content | refPutInPlay |  |
| 100456 | Crusade: Brussels | Political Action | has-content | refPutInPlay |  |
| 100457 | Crusade: Chicago | Political Action | has-content | refPutInPlay |  |
| 100458 | Crusade: Detroit | Political Action | has-content | refPutInPlay |  |
| 100459 | Crusade: Dublin | Political Action | has-content | refPutInPlay |  |
| 100460 | Crusade: Frankfurt | Political Action | has-content | refPutInPlay |  |
| 100461 | Crusade: Geneva | Political Action | has-content | refPutInPlay |  |
| 100462 | Crusade: Houston | Political Action | has-content | refPutInPlay |  |
| 100463 | Crusade: Istanbul | Political Action | has-content | refPutInPlay |  |
| 100464 | Crusade: London | Political Action | has-content | refPutInPlay |  |
| 100465 | Crusade: Mexico City | Political Action | has-content | refPutInPlay |  |
| 100466 | Crusade: Miami | Political Action | has-content | refPutInPlay |  |
| 100467 | Crusade: New York | Political Action | has-content | refPutInPlay |  |
| 100468 | Crusade: Paris | Political Action | has-content | refPutInPlay |  |
| 100469 | Crusade: Philadelphia | Political Action | has-content | refPutInPlay |  |
| 100470 | Crusade: Pittsburgh | Political Action | has-content | refPutInPlay |  |
| 100471 | Crusade: Rome | Political Action | has-content | refPutInPlay |  |
| 100472 | Crusade: Toronto | Political Action | has-content | refPutInPlay |  |
| 100473 | Crusade: Washington, D.C. | Political Action | has-content | refPutInPlay |  |
| 100474 | The Crusader Sword | Equipment | empty |  |  |
| 100475 | Cry Wolf | Ally | bespoke |  |  |
| 100477 | Cryptic Mission | Action | has-content | prevent, actionStealth |  |
| 100479 | Cull the Herd | Action | has-content | actionStealth |  |
| 100480 | Cultivated Blood Shortage | Master | has-content | modifyStealth |  |
| 100481 | Cunctator Motion | Political Action | empty |  |  |
| 100482 | Curmudgeon | Master | bespoke |  |  |
| 100483 | Curse of Nitocris | Master | empty |  |  |
| 100484 | D'habi Revenant | Retainer | fixed | modifyBleed | fixed (0.12.15) |
| 100486 | Daemonic Possession | Action | has-content | actionStealth |  |
| 100487 | Dagger | Equipment | empty |  |  |
| 100488 | Dagon's Call | Combat | fixed | press, prevent | fixed (0.12.05) |
| 100489 | Dam the Heart's River | Combat | has-content | maneuver |  |
| 100490 | The Damned | Master | has-content |  |  |
| 100491 | Danse Macabre | Master | empty |  |  |
| 100496 | Darkling Trickery | Combat | has-content | maneuver, press, maneuver, press |  |
| 100497 | Darkness Within | Combat | has-content | maneuver, strikeCombatEnds |  |
| 100498 | Darksight | Reaction | fixed | modifyIntercept, actionStealth, putInPlayOnTarget | fixed (0.12.12) |
| 100499 | Dartmoor, England | Equipment | fixed | modifyStealth | fixed (0.12.09) |
| 100500 | Dauntain Black Magician | Ally | fixed |  | fixed (0.12.19) |
| 100502 | Day Operation | Action Modifier | fixed | actionStealth | fixed (0.12.12) |
| 100503 | Dead Hand | Combat | fixed | strikeHandBonus, strikeHandBonus | fixed (0.12.10) |
| 100505 | The Deadliest Sin | Reaction | fixed | modifyIntercept | fixed (0.12.12) |
| 100508 | Death of the Drum | Combat | fixed | maneuver, maneuver | fixed (0.12.04) |
| 100509 | Death Pact | Action | has-content | actionStealth |  |
| 100512 | Decompose | Action | has-content | additionalStrike, press, actionStealth |  |
| 100513 | Deed the Heart's Desire | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 100514 | Deep Cover Agent | Action | has-content | actionStealth |  |
| 100517 | Defender of the Haven | Action | has-content | actionStealth |  |
| 100522 | Demonstration | Master | empty |  |  |
| 100524 | Deny | Action Modifier/Combat | has-content | modifyStealth, press |  |
| 100525 | Deploy the Hand | Political Action | has-content | prevent |  |
| 100527 | Derange | Action | has-content | actionStealth |  |
| 100528 | Descent into Darkness | Action | has-content | actionStealth |  |
| 100530 | Despiral | Action | has-content | actionStealth |  |
| 100531 | Destructive Secrets | Action | has-content | actionStealth |  |
| 100532 | Detect Authority | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept |  |
| 100534 | Determine | Reaction | has-content | modifyIntercept |  |
| 100535 | Development | Master | has-content | drawFromResearchAreaInsteadOfLibrary |  |
| 100536 | Deviki Prasanta | Ally | has-content |  |  |
| 100537 | Devil-Channel: Back | Combat | has-content | additionalStrike |  |
| 100538 | Devil-Channel: Feet | Combat | has-content | strikeDodge, press |  |
| 100539 | Devil-Channel: Hands | Combat | has-content | press |  |
| 100540 | Devil-Channel: Throat | Action Modifier | has-content | modifyStealth |  |
| 100542 | Diabolic Lure | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 100543 | The Diamond Thunderbolt | Master | empty |  |  |
| 100544 | Din of the Damned | Action Modifier | has-content | modifyStealth |  |
| 100546 | Dirty Contract | Master | has-content | modifyStealth |  |
| 100547 | Dirty Little Secrets | Action Modifier | has-content | modifyStealth |  |
| 100548 | Dis Pater | Master | has-content | modifyBleed |  |
| 100551 | Discern | Power | has-content | modifyIntercept |  |
| 100552 | Disciple of Lazarus | Action | has-content | actionStealth |  |
| 100553 | Disease | Combat | fixed | opposingStrength, opposingStrength | fixed (0.12.10) |
| 100555 | Disguised Weapon | Combat | has-content | maneuver |  |
| 100556 | Dismemberment of Osiris | Action | has-content | actionStealth |  |
| 100561 | Dive Bomb | Action | has-content | modifyStealth, press, actionStealth |  |
| 100562 | Dive into Madness | Action | has-content | modifyBleed, actionStealth |  |
| 100565 | Divine Image | Action Modifier | has-content | modifyBleed, prevent, addStrength |  |
| 100566 | Divine Sign | Action | has-content | actionStealth |  |
| 100569 | Dogs of War | Political Action | has-content | modifyStealth |  |
| 100571 | Domain of Evernight | Action Modifier | fixed | modifyStealth, actorCombatRider, unlockActor | fixed (0.12.12) |
| 100574 | Dominion | Master | empty |  |  |
| 100575 | Donate | Power | has-content | modifyBleed, modifyIntercept, addStrength |  |
| 100578 | Draba | Action/Reaction | has-content | actionStealth, setStealthZero, putInPlayOnTarget |  |
| 100579 | Draeven Softfoot | Ally | has-content | prevent |  |
| 100583 | Dramatic Upheaval | Political Action | empty |  |  |
| 100584 | Draught of the Soul | Action Modifier/Combat | has-content | modifyBleed, modifyIntercept, modifyBleed, modifyIntercept |  |
| 100587 | Dream World | Action | has-content | modifyBleed, actionStealth |  |
| 100589 | Drink the Blood of Ahriman | Action | has-content | addStrength, actionStealth |  |
| 100590 | Drop Point Network | Master | has-content | removeCardsFromAshHeap |  |
| 100592 | Dual Form | Action | bespoke | actionStealth, unlockActor, actionStealth |  |
| 100593 | Duma Rafiki | Retainer | shell |  |  |
| 100595 | Dusk Work | Action Modifier | has-content | modifyStealth |  |
| 100596 | Dust to Dust | Combat | fixed | press, strikeDodge, strikeDodge | fixed (0.12.10) |
| 100599 | Ears of the Hare | Reaction | fixed | modifyIntercept, modifyIntercept | fixed (0.12.06) |
| 100603 | Earth-Feeder | Action | has-content | modifyStealth |  |
| 100606 | Ebony Fox Hunt | Master | has-content | cancelBloodHuntGeneric |  |
| 100607 | Eccentric Billionaire | Ally | has-content |  |  |
| 100608 | Echo of Harmonies | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 100610 | Ecstasy | Reaction | fixed | modifyIntercept | fixed (0.12.12) |
| 100611 | Ecstatic Agony | Action | has-content | press, actionStealth |  |
| 100612 | Edge Explosion | Event | has-content |  |  |
| 100613 | Edge of the World | Action Modifier | has-content | modifyStealth |  |
| 100614 | Edge Vitiation | Action | has-content | actionStealth |  |
| 100615 | Edged Illusion | Action | has-content | damageActingMinion |  |
| 100621 | Elder Michaelis's Hold | Reaction | has-content | modifyIntercept |  |
| 100622 | The Eldest Are Kholo | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 100623 | The Eldest Command Undeath | Political Action | empty |  |  |
| 100626 | Elephant Guardian | Retainer | fixed |  | fixed (0.12.15) |
| 100627 | Elixir of Distillation | Equipment | empty |  |  |
| 100634 | Emerald Legionnaire | Ally | has-content |  |  |
| 100635 | Emergency Powers | Action | has-content | actionStealth |  |
| 100637 | Emergency Rations | Action | has-content | actionStealth |  |
| 100639 | Empowering the Puppet King | Action Modifier | fixed | modifyBleed | fixed (0.12.08) |
| 100641 | Enchanted Marionette | Equipment | fixed | modifyBleed, modifyStealth | fixed (0.12.09) |
| 100642 | Enforcer | Action | has-content | addStrength, actionStealth |  |
| 100643 | Engling Fury | Action | has-content | actionStealth, actionStealth |  |
| 100645 | Enkil Cog | Action Modifier | has-content | afterResolutionAttach |  |
| 100648 | Ensconced | Action/Reaction | has-content | actionStealth, unlockSelf |  |
| 100649 | Ensemble | Action Modifier | fixed | modifyStealth | fixed (0.12.12) |
| 100650 | Enticement | Action | has-content | actionBurnEdgeForPreyPool, actionBurnEdgeForPreyPool |  |
| 100651 | Entombment | Combat | fixed | strikeIncapacitate, strikeIncapacitate | fixed (0.12.10) |
| 100654 | Ephor | Master | has-content | modifyStealth, modifyIntercept |  |
| 100655 | Epiphany | Action | has-content | actionStealth |  |
| 100657 | Erebus Mask | Equipment | fixed | modifyStealth | fixed (0.12.09) |
| 100658 | Erosion | Action | has-content | actionStealth |  |
| 100659 | Eruption of Vitae | Combat | fixed | maneuver | fixed (0.12.11) |
| 100661 | Escaped Mental Patient | Ally | has-content |  |  |
| 100662 | Esgrima | Master | empty |  |  |
| 100663 | Esprit de Corps | Action | has-content | addStrength, actionStealth, addStrength, actionStealth |  |
| 100665 | The Eternal Mask | Action | has-content | modifyBleed, actionStealth |  |
| 100667 | The Eternals of Sirius | Master | has-content | gainPool |  |
| 100668 | Evil Eye | Combat/Reaction | has-content | modifyIntercept |  |
| 100669 | Ex Nihilo | Action | has-content | modifyStealth, actionStealth |  |
| 100670 | Excellent Thirst | Action Modifier | has-content | modifyStealth |  |
| 100673 | Exile | Action | has-content | actionStealth |  |
| 100674 | Expiate | Combat | has-content | press, strikeCombatEnds |  |
| 100675 | Extortion | Reaction | has-content | modifyIntercept |  |
| 100677 | Exuding Blood | Combat | fixed | strikeDamage, strikeDamage | fixed (0.12.10) |
| 100678 | Eye of Hazimel | Equipment | bespoke |  |  |
| 100679 | Eye of Unforgiving Heaven | Combat | has-content | maneuver, maneuver |  |
| 100681 | Eyes of Blades | Combat | has-content | strikeDodge, prevent, strikeDodge, prevent |  |
| 100682 | Eyes of Chaos | Action Modifier | fixed | modifyBleed, modifyBleed | fixed (0.12.12) |
| 100683 | Eyes of the Beast | Reaction | has-content | modifyIntercept, modifyIntercept, press |  |
| 100684 | Eyes of the Dead | Reaction | fixed | modifyIntercept | fixed (0.12.08) |
| 100685 | Eyes of the Night | Reaction | fixed | modifyIntercept, modifyIntercept, press | fixed (0.12.06) |
| 100686 | Eyes of the Serpent | Action Modifier/Combat | has-content | strikeCombatEnds |  |
| 100689 | Fae Contortion | Action Modifier/Combat | has-content | modifyStealth, modifyStealth, modifyStealth, modifyStealth |  |
| 100690 | Faerie Wards | Reaction | fixed | modifyIntercept, modifyIntercept | fixed (0.12.08) |
| 100691 | Failsafe | Master | has-content | gainPool |  |
| 100694 | Falcon's Eye | Reaction | fixed | modifyIntercept, modifyIntercept, modifyIntercept | fixed (0.12.06) |
| 100695 | Fall of the Camarilla | Event | has-content |  |  |
| 100696 | Fall of the Sabbat | Event | has-content |  |  |
| 100697 | False Resonance | Action Modifier | has-content | modifyStealth |  |
| 100699 | Familial Bond | Reaction | has-content | modifyIntercept |  |
| 100700 | Fanfare for Elysium | Political Action | has-content | actionStealth, actionStealth |  |
| 100701 | Fantasy World | Action | has-content | actionStealth, unlockSelf |  |
| 100702 | Far Fatuus | Combat | fixed | prevent | fixed (0.12.04) |
| 100705 | Fast Reaction | Reaction | has-content | press |  |
| 100706 | Fata Amria | Combat/Reaction | has-content | strikeDodge |  |
| 100707 | Fata Morgana | Action Modifier | fixed | modifyStealth, modifyBleed, modifyStealth, modifyBleed | fixed (0.12.12) |
| 100708 | Fatuus Mastery | Action | has-content | actionStealth |  |
| 100710 | Fear of Mekhet | Master | empty |  |  |
| 100711 | Fear of the Void Below | Combat | fixed | maneuver, press, maneuver, press | fixed (0.12.11) |
| 100712 | Fee Stake: Boston | Action | has-content | actionStealth, attachSelf |  |
| 100713 | Fee Stake: Corte | Action | has-content | actionStealth, attachSelf |  |
| 100714 | Fee Stake: Los Angeles | Action | has-content | actionStealth, attachSelf |  |
| 100715 | Fee Stake: New York | Action | has-content | actionStealth, attachSelf |  |
| 100716 | Fee Stake: Perth | Action | has-content | actionStealth, attachSelf |  |
| 100717 | Fee Stake: Seattle | Action | has-content | actionStealth, attachSelf |  |
| 100718 | Feline Saboteur | Action | has-content | actionStealth, actionStealth |  |
| 100721 | Feral Spirit | Master | empty |  |  |
| 100725 | Field Training | Action | has-content | actionStealth, unlockSelf |  |
| 100728 | Filchware's Pawn Shop | Master | has-content | modifyStealth |  |
| 100730 | Final Loosening | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept |  |
| 100732 | Finding the Path | Political Action | empty |  |  |
| 100733 | Fire Dance | Action | has-content | actionStealth |  |
| 100735 | Fire on the Mountain | Action | has-content | actionStealth |  |
| 100737 | First Tradition: The Masquerade | Political Action | empty |  |  |
| 100739 | Flak Jacket | Equipment | fixed | prevent | fixed (0.12.09) |
| 100741 | Flames of the Netherworld | Combat | fixed | strikeDamage, strikeDamage, strikeDamage | fixed (0.12.04) |
| 100745 | Flash Grenade | Equipment | fixed | strikeCombatEnds | fixed (0.12.09) |
| 100746 | Fleecing the Gaje | Action | has-content | actionStealth |  |
| 100750 | Fleshcraft | Combat | fixed | actionStealth, putInPlayOnTarget | fixed (0.12.10) |
| 100751 | Flow Within the Mountain | Combat | fixed | press, strikeCombatEnds, strikeCombatEnds, continueAsUnblocked | fixed (0.12.04) |
| 100754 | Foldable Machine Gun | Equipment | fixed | additionalStrike, maneuver | fixed (0.12.09) |
| 100755 | Folderol | Reaction | fixed | modifyIntercept, modifyIntercept | fixed (0.12.06) |
| 100756 | Follow the Alpha | Action Modifier | has-content | modifyStealth |  |
| 100757 | Follow the Blood | Reaction | has-content | modifyIntercept, press |  |
| 100759 | Force of Will | Action | has-content | modifyBleed, prevent, unpreventableAggravatedDamage |  |
| 100761 | Forced March | Action Modifier | fixed | modifyStealth, modifyStealth | fixed (0.12.08) |
| 100764 | Foresee | Power | has-content | maneuver |  |
| 100766 | Forest of Shadows | Master | empty |  |  |
| 100767 | Forger's Hammer | Action Modifier | has-content | modifyStealth |  |
| 100770 | Form of Corruption | Action | has-content | actionStealth, putInPlayOnSuccess |  |
| 100773 | Form of the Serpent | Action Modifier/Combat | has-content | modifyStealth, modifyStealth |  |
| 100775 | Fortschritt Library | Master | has-content | searchLibraryGehennaEvent |  |
| 100778 | Foul Blood | Reaction | has-content | prevent |  |
| 100779 | Foundation Exhibit | Master | empty |  |  |
| 100780 | Founders of the Ebony Kingdom | Action | has-content | actionStealth |  |
| 100781 | The Fourth Cycle | Event | has-content |  |  |
| 100783 | Fractura | Combat | has-content | strikeDodge, additionalStrike, addStrength, strikeDodge, additionalStrike, addStrength |  |
| 100786 | The Framing | Action | has-content | actionStealth |  |
| 100787 | Framing an Ancient Grudge | Master | empty |  |  |
| 100789 | Free Fight | Combat | has-content | press |  |
| 100790 | Free States Rant | Political Action | empty |  |  |
| 100791 | Frenzy | Master | has-content | press |  |
| 100792 | Friend of Mine | Reaction | fixed | modifyIntercept, modifyIntercept, modifyIntercept | fixed (0.12.08) |
| 100795 | Frozen Object | Action | has-content | prevent, actionStealth, putInPlayOnSelf, prevent, actionStealth, putInPlayOnSelf |  |
| 100797 | Funeral Wake | Reaction | fixed | modifyIntercept | fixed (0.12.12) |
| 100798 | Galaric's Legacy | Master | empty |  |  |
| 100800 | Game of Malkav | Master | has-content | gainPool |  |
| 100801 | Games of Instinct | Action | has-content | actionStealth |  |
| 100802 | Gang Tactics | Action Modifier | has-content | modifyStealth |  |
| 100803 | Gang Territory | Master | empty |  |  |
| 100804 | Gangrel Atavism | Master | empty |  |  |
| 100805 | Gangrel Conspiracy | Master | has-content | cancelBloodHuntGeneric |  |
| 100806 | Gangrel Justicar | Political Action | empty |  |  |
| 100808 | Gargoyle Slave | Ally | fixed | prevent, actionStealth | fixed (0.12.16) |
| 100810 | Garrote | Equipment | empty |  |  |
| 100813 | Gear Up | Action | has-content | modifyStealth, addStrength, actionStealth, unlockSelf, modifyStealth, addStrength, actionStealth, unlockSelf, modifyStealth, addStrength, actionStealth, unlockSelf |  |
| 100814 | Gemini's Mirror | Combat | has-content | strikeDodge, maneuver, strikeDodge, maneuver |  |
| 100815 | Gestalt | Reaction | has-content | modifyIntercept |  |
| 100816 | Ghost-Eater | Action | has-content | modifyStealth |  |
| 100818 | Ghoul Messenger | Retainer | has-content | actionStealth |  |
| 100819 | Ghoul Retainer | Retainer | shell |  |  |
| 100820 | Ghouled | Action Modifier | has-content | modifyStealth |  |
| 100821 | Ghouled Street Thug | Ally | fixed |  | fixed (0.12.16) |
| 100822 | The Ghouls of Plaza Morería | Ally | has-content | modifyStealth, maneuver, actionStealth |  |
| 100823 | Gianna di Canneto | Ally | has-content | prevent |  |
| 100825 | Gift of Bellona | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 100826 | Gift of Experience | Master | empty |  |  |
| 100828 | Gift of Sleep | Action Modifier/Reaction | has-content | modifyStealth, endAction, modifyStealth, endAction |  |
| 100829 | Giovanni Acceptance | Political Action | empty |  |  |
| 100830 | Giovanni Discrimination | Master | empty |  |  |
| 100831 | Gird Minions | Master | has-content | moveBloodFromPoolToVampires |  |
| 100832 | Giulia Giovanni Abruzzina | Ally | fixed |  | fixed (0.12.16) |
| 100833 | Giuseppe, Gravedigger | Retainer | fixed | modifyStealth | fixed (0.12.15) |
| 100835 | Glare of Lies | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 100837 | Glass Walker Pact | Master | empty |  |  |
| 100839 | Glutton | Master | empty |  |  |
| 100840 | Go Anarch | Action | has-content | actionStealth, unlockSelf |  |
| 100841 | Goblinism | Action | has-content | actionStealth, burnLocation, searchLibraryGeneric, actionStealth, burnLocation, searchLibraryGeneric |  |
| 100843 | Goodnight, Sweet Prince | Master | empty |  |  |
| 100844 | Goth Band | Ally | bespoke |  |  |
| 100846 | Gramle | Action | has-content | actionStealth |  |
| 100847 | Gran Madre di Dio, Italy | Equipment | empty |  |  |
| 100849 | The Grandest Trick | Action Modifier | has-content | modifyStealth |  |
| 100850 | Grasp of the Python | Combat | fixed | press | fixed (0.12.11) |
| 100851 | Grasp the Ghostly | Action | has-content | actionStealth |  |
| 100853 | Great Symposium | Master | empty |  |  |
| 100854 | Greater Curse | Action | has-content | actionStealth, actionStealth |  |
| 100856 | Gremlins | Action | has-content | actionStealth, modifyBleed, actionStealth, modifyBleed |  |
| 100858 | Grey Thorne | Ally | has-content |  |  |
| 100859 | Groaning Corpse | Combat | has-content | maneuver |  |
| 100865 | Guarded Rubrics | Equipment | has-content | modifyBleed |  |
| 100867 | Guardian Ghoul | Ally | has-content |  |  |
| 100868 | Guardian Vigil | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept, modifyIntercept, modifyIntercept, modifyIntercept |  |
| 100869 | Guide and Mentor | Master | shell | putInPlayMaster |  |
| 100870 | Guinea-Bissau Carnival | Master | shell | putInPlayMaster |  |
| 100873 | The Guruhi Are the Land | Action Modifier | has-content | modifyBleed |  |
| 100874 | Guruhi Kholo | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 100876 | Hackerspace | Master | bespoke |  |  |
| 100877 | Hag's Wrinkles | Action Modifier | has-content | modifyBleed, modifyBleed |  |
| 100878 | Hall of Hades' Court | Action Modifier/Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 100879 | Hall of Mirrors | Combat | fixed | maneuver, maneuver | fixed (0.12.04) |
| 100880 | Hand Contract | Master | has-content | modifyStealth |  |
| 100881 | Hand Intervention | Political Action | empty |  |  |
| 100882 | Hand of Conrad | Equipment | empty |  |  |
| 100883 | Hanging Fermata | Master | empty |  |  |
| 100884 | Haqim's Law: Judgment | Master | has-content | modifyStealth, lockVampire |  |
| 100885 | Haqim's Law: Leadership | Action | has-content | actionStealth |  |
| 100886 | Harass | Action | has-content | press |  |
| 100887 | Hard Case | Reaction | has-content | modifyBleed, modifyBleed |  |
| 100888 | Harmony | Action | has-content | actionStealth |  |
| 100890 | Harzomatuili | Ally | fixed | modifyIntercept, maneuver | fixed (0.12.16) |
| 100891 | Hatch the Viper | Retainer | has-content | prevent, prevent |  |
| 100892 | Hatchling | Action | has-content | actionStealth |  |
| 100893 | Haunt | Action | has-content | actionStealth, putInPlayOnTarget, burnLocationOnDirectedAction |  |
| 100894 | The Haunting | Action | has-content | actionStealth, putInPlayOnTarget, drainBloodLife |  |
| 100895 | Haven Affinity | Master | empty |  |  |
| 100896 | Haven Hunting | Action | has-content | actionStealth |  |
| 100899 | Hay Ride | Action Modifier | has-content | modifyStealth |  |
| 100901 | Healing Touch | Action | has-content | actionStealth, actionUnlockMinion, actionStealth, addLifeAlly, actionStealth, rescueFromTorpor |  |
| 100902 | Heart of Darkness | Action | has-content | prevent |  |
| 100905 | Heart's Desire | Action Modifier | fixed | modifyBleed, modifyBleed | fixed (0.12.06) |
| 100907 | Heaven's Gate | Combat | has-content | prevent, prevent |  |
| 100908 | Heidelberg Castle, Germany | Master | empty |  |  |
| 100911 | Hellhound | Ally | fixed |  | fixed (0.12.16) |
| 100912 | Herald of Topheth | Ally | fixed |  | fixed (0.12.17) |
| 100914 | Hexaped | Ally | has-content | modifyBleed, modifyStealth |  |
| 100915 | Hexe | Combat | fixed | strikeDamage, strikeDamage, strikeDamage | fixed (0.12.10) |
| 100916 | Hidden Lurker | Action Modifier | has-content | press |  |
| 100917 | Hidden Pathways | Action | has-content | actionStealth |  |
| 100919 | Hide | Power | has-content | maneuver |  |
| 100920 | Hide the Heart | Reaction | has-content | modifyBleed, modifyBleed, modifyBleed |  |
| 100922 | Hiding in the Open | Political Action | has-content | modifyBleed |  |
| 100923 | Hierophant | Political Action | empty |  |  |
| 100924 | High Aye | Action Modifier | has-content | modifyStealth |  |
| 100926 | High Museum of Art, Atlanta | Master | has-content | gainPool |  |
| 100927 | High Orun | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 100928 | High Stakes | Political Action | empty |  |  |
| 100929 | High Top | Ally | fixed | modifyIntercept, additionalStrike, maneuver | fixed (0.12.17) |
| 100930 | Highway Haven: RV | Equipment | has-content | modifyStealth, press |  |
| 100931 | Hive Mind | Action | has-content | actionStealth |  |
| 100933 | Honor the Elders | Political Action | empty |  |  |
| 100934 | Horrid Form | Combat | fixed | addStrength, addStrength, preventEachRound | fixed (0.12.10) |
| 100935 | Horrid Reality | Combat | has-content | maneuver, searchLibraryWeapon |  |
| 100940 | Houngan | Master | has-content | actionStealth |  |
| 100941 | Hourglass of the Mind | Action | bespoke | actionStealth, actionDrawThenDiscard, actionStealth, actionStealth, attachSelf |  |
| 100942 | House of Sorrow | Master | empty |  |  |
| 100943 | Humanitas | Master | has-content | modifyStealth |  |
| 100947 | I am Legion | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 100948 | Ignis Fatuus | Reaction | has-content | modifyIntercept |  |
| 100949 | Ignore the Searing Flames | Combat | fixed | prevent, prevent, prevent | fixed (0.12.11) |
| 100950 | Igoli's Loyalty | Action Modifier | has-content | modifyStealth |  |
| 100951 | Illegal Search and Seizure | Master | has-content | unpreventableDamageToBearer |  |
| 100952 | Illegalism | Action | has-content | modifyBleed, actionStealth, modifyBleed, actionStealth, modifyBleed, actionStealth |  |
| 100953 | Illuminate | Power | has-content | modifyIntercept |  |
| 100954 | Illusions of the Kindred | Combat | has-content | strikeCombatEnds, strikeCombatEnds |  |
| 100955 | Illusory Resources | Action | has-content | actionStealth |  |
| 100956 | Ilomba | Retainer | has-content | modifyStealth |  |
| 100957 | Immaculate Vitae | Reaction | has-content | modifyIntercept, blockRestriction, putInPlayOnTarget |  |
| 100958 | Immense Size | Combat | fixed | modifyBleed, modifyBleed, addStrength | fixed (0.12.04) |
| 100960 | Imperator | Political Action | empty |  |  |
| 100961 | Imperial Decree | Action | has-content | actionStealth, putInPlayOnSuccess |  |
| 100962 | Imposing Phantasm | Combat | fixed | additionalStrike, strikeCombatEnds, addStrength | fixed (0.12.10) |
| 100963 | Imprison | Combat | has-content | maneuver, press |  |
| 100964 | Improvised Flamethrower | Equipment | fixed | prevent | fixed (0.12.09) |
| 100966 | Impundulu | Ally | fixed | modifyStealth, maneuver | fixed (0.12.17) |
| 100967 | In Memory of the Two Lands | Master | has-content | modifyBleed, addStrength |  |
| 100969 | Inceptor | Master | bespoke |  |  |
| 100972 | Incriminating Videotape | Equipment | empty |  |  |
| 100974 | Inevitability of the Void | Action Modifier | has-content | modifyBleed, modifyBleed |  |
| 100975 | Infamous Insurgent | Master | empty |  |  |
| 100976 | Infamous Warlock | Master | has-content |  |  |
| 100978 | Infernal Familiar | Retainer | shell |  |  |
| 100979 | Infernal Pact | Master | empty |  |  |
| 100980 | Infernal Pursuit | Combat | has-content | press, press |  |
| 100981 | Infernal Servitor | Ally | has-content |  |  |
| 100982 | Inflict | Combat | has-content | prevent |  |
| 100983 | Informant | Ally | has-content |  |  |
| 100985 | Information Network | Master | has-content | modifyIntercept |  |
| 100986 | Inner Essence | Combat | fixed | maneuver | fixed (0.12.11) |
| 100988 | Inquisition | Action | has-content | prevent, actionStealth |  |
| 100989 | Inscription | Equipment | shell | putInPlayEquipment |  |
| 100990 | Inside Dirt | Action | has-content | actionStealth |  |
| 100991 | Inspire | Power | has-content | actionStealth |  |
| 100992 | Inspire Greatness | Action Modifier | has-content | addStrength, addStrength |  |
| 100994 | Instantaneous Transformation | Action Modifier | fixed | modifyStealth, unlockAfterAction, modifyStealth, unlockAfterAction | fixed (0.12.06) |
| 100997 | Insurance Scam | Master | shell | putInPlayMaster |  |
| 100998 | Internal Recursion | Reaction | has-content | blockerCombatRider, blockerCombatRider, blockerCombatRider, blockerCombatRider |  |
| 101000 | Into the Fire | Master | empty |  |  |
| 101001 | Into Thin Air | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101002 | Inveraray, Scotland | Equipment | fixed |  | fixed (0.12.13) |
| 101004 | Invitation Accepted | Political Action | empty |  |  |
| 101005 | Invoke Poison Glands | Combat | has-content | maneuver |  |
| 101006 | Invoking the Beast | Combat | has-content | press, addStrength |  |
| 101009 | Iron Heart | Reaction | has-content | modifyBleed, modifyBleed |  |
| 101011 | Ishtarri Kholo | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 101012 | Ishtarri Warlord | Master | has-content | putInPlayOnIshtarri, grantOptionalManeuverOrPress |  |
| 101013 | Island of Yiaros | Master | empty |  |  |
| 101016 | Jack of Both Sides | Action | has-content | actionStealth |  |
| 101017 | Jackal | Retainer | fixed | modifyStealth | fixed (0.12.15) |
| 101019 | Jake Washington | Master | empty |  |  |
| 101020 | Jar of Skin Eaters | Equipment | has-content | actionStealth |  |
| 101021 | Jar the Soul | Action | has-content | modifyBleed, modifyBleed |  |
| 101023 | The Jones | Combat | fixed | strikeDodge, press, strikeDodge, press | fixed (0.12.04) |
| 101024 | Joseph Pander | Master | empty |  |  |
| 101025 | Joumlon's Axe | Equipment | fixed |  | fixed (0.12.14) |
| 101026 | Journal of Hrorsh | Equipment | empty |  |  |
| 101029 | Judgment: Death to the Brujah! | Action | has-content | actionStealth |  |
| 101030 | Jungle Hunting Ground | Master | empty |  |  |
| 101031 | Justicar Retribution | Political Action | empty |  |  |
| 101033 | Karavalanisha Vrana | Equipment | fixed | actionStealth | fixed (0.12.13) |
| 101035 | Kaymakli Fragment | Equipment | has-content | actionStealth |  |
| 101036 | Kaymakli Nightmares | Master | empty |  |  |
| 101037 | Kduva's Mask | Equipment | has-content | modifyBleed |  |
| 101039 | Kerrie | Equipment | empty |  |  |
| 101041 | Keystone Kine | Action | has-content | modifyBleed, modifyBleed, modifyBleed |  |
| 101044 | The Khabar: Honor | Combat | has-content | maneuver |  |
| 101046 | Khazar's Diary (Endless Night) | Action | has-content | modifyStealth, actionStealth |  |
| 101048 | Khobar Towers, Al-Khubar | Master | has-content | gainPool |  |
| 101051 | Kindred Manipulation | Action Modifier | has-content | modifyStealth |  |
| 101052 | Kindred Restructure | Political Action | empty |  |  |
| 101054 | Kindred Society Games | Master | empty |  |  |
| 101055 | Kindred Spirits | Action | has-content | actionBleed, poolGainOnBleedSuccess, actionBleed, poolGainOnBleedSuccess |  |
| 101058 | King's Favor | Reaction | has-content | modifyIntercept |  |
| 101061 | Kiss of Lachesis | Action | has-content | actionStealth, actionStealth |  |
| 101062 | The Kiss of Ra | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 101064 | Knotted Cord | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 101065 | Kpist m/45 | Equipment | fixed | additionalStrike, maneuver | fixed (0.12.09) |
| 101066 | Kraken's Kiss | Combat | has-content | press |  |
| 101069 | Kuta | Political Action | has-content | modifyStealth |  |
| 101074 | Last Stand | Master | empty |  |  |
| 101076 | Lazarene Inquisitor | Master | has-content | modifyStealth |  |
| 101077 | Lead Fist | Combat | fixed | press, press | fixed (0.12.11) |
| 101078 | Leadership Vacuum | Master | empty |  |  |
| 101079 | Leapfrog | Combat | fixed | maneuver, strikeCombatEnds, maneuver, strikeCombatEnds | fixed (0.12.04) |
| 101080 | Learjet | Equipment | empty |  |  |
| 101083 | Leech | Action | has-content | actionStealth |  |
| 101084 | Left for Dead | Master | has-content | strikeCombatEnds |  |
| 101085 | Legacy | Action | has-content | actionStealth |  |
| 101086 | Legacy of Caine | Master | has-content |  |  |
| 101087 | Legacy of Pander | Political Action | has-content | modifyStealth |  |
| 101088 | Legacy of Power | Reaction | has-content | modifyIntercept |  |
| 101090 | Legend of the Leopard | Action | has-content | actionStealth |  |
| 101091 | Legendary Vampire | Master | has-content | modifyBleed, modifyStealth |  |
| 101092 | Legion | Action | has-content | actionStealth |  |
| 101094 | Leonardo, Mortician | Ally | fixed | actionStealth | fixed (0.12.18) |
| 101101 | Liberty Club Intrigue | Action | has-content | actionStealth |  |
| 101105 | Lifeless Tongues | Action | has-content | actionStealth |  |
| 101106 | Light Intensifying Goggles | Equipment | empty |  |  |
| 101108 | Lilith's Blessing | Master | bespoke |  |  |
| 101109 | Lily Prelude | Political Action | empty |  |  |
| 101111 | Liquefy the Mortal Coil | Combat | has-content | strikeCombatEnds |  |
| 101112 | Liquidation | Master | has-content | burnLibraryForPool |  |
| 101113 | Little Mountain Cemetery | Action | has-content | actionStealth |  |
| 101115 | Living Wood Staff | Equipment | empty |  |  |
| 101116 | Lobotomy | Action Modifier | has-content | modifyStealth |  |
| 101117 | Local 1111 | Equipment | fixed | actionStealth | fixed (0.12.13) |
| 101118 | Lock | Action | has-content | modifyStealth |  |
| 101119 | Loki's Gift | Action | has-content | modifyStealth |  |
| 101121 | Loner | Master | bespoke |  |  |
| 101122 | Loose Cannon | Action Modifier | has-content | modifyStealth, modifyStealth, modifyStealth |  |
| 101123 | Lord of Serenity | Action | has-content | actionStealth, actionStealth |  |
| 101124 | Loss | Action | has-content | modifyBleed |  |
| 101130 | Loyalist | Reaction | has-content | modifyIntercept |  |
| 101132 | Lunatic Eruption | Action | has-content | prevent |  |
| 101134 | Lure of the Serpent | Action | has-content | actionStealth |  |
| 101135 | Lyndhurst Estate, New York | Equipment | fixed |  | fixed (0.12.13) |
| 101138 | Madman's Quill | Action | has-content | modifyBleed, modifyBleed |  |
| 101139 | Madness Network | Master | empty |  |  |
| 101140 | Madness of the Bard | Master | empty |  |  |
| 101141 | Madrigal | Action Modifier/Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101146 | Make an Example | Action Modifier | has-content | prevent |  |
| 101149 | Maleficia | Master | empty |  |  |
| 101151 | Malkavian Derangement: Alternate Personality | Master | empty |  |  |
| 101152 | Malkavian Derangement: Paranoia | Master | empty |  |  |
| 101153 | Malkavian Game | Master | empty |  |  |
| 101154 | Malkavian Justicar | Political Action | has-content |  |  |
| 101155 | Malkavian Prank | Master | empty |  |  |
| 101157 | The Malkavian Seven Miseries | Master | empty |  |  |
| 101159 | Malleable Visage | Action Modifier | has-content | modifyStealth |  |
| 101161 | Mantle of the Bestial Majesty | Action | has-content | addStrength, actionStealth |  |
| 101163 | Mapatano Utando | Master | empty |  |  |
| 101164 | Marijava Ghoul | Retainer | fixed | modifyStealth | fixed (0.12.15) |
| 101165 | Marijava Thuggee | Ally | fixed |  | fixed (0.12.19) |
| 101166 | Mark of Damnation | Action | has-content | press, addStrength |  |
| 101169 | Marked Path | Action Modifier | has-content | modifyStealth |  |
| 101170 | Marked Territory | Action | has-content | actionStealth |  |
| 101172 | The Marrakesh Codex | Master | empty |  |  |
| 101173 | Martial Ritus | Action | has-content | addStrength, actionStealth |  |
| 101174 | Martinelli's Ring | Equipment | empty |  |  |
| 101176 | Masai Blood Milk | Action | has-content | addStrength, actionStealth |  |
| 101177 | Masca | Action Modifier | has-content | modifyStealth, additionalStrike, modifyStealth, additionalStrike |  |
| 101179 | Mask of a Thousand Faces | Action Modifier | has-content | modifyStealth |  |
| 101180 | Masochism | Action | has-content | actionStealth |  |
| 101181 | Masque of Judas | Combat | fixed | maneuver, press, maneuver, press | fixed (0.12.11) |
| 101182 | Masquer | Retainer | has-content | modifyIntercept |  |
| 101185 | Mass Reality | Action | has-content | actionStealth |  |
| 101186 | Massassi's Honor | Action Modifier | has-content | modifyStealth |  |
| 101188 | Mayaparisatya | Combat | fixed | prevent | fixed (0.12.04) |
| 101189 | Mbare Market, Harare | Master | empty |  |  |
| 101191 | Meat Hook | Equipment | has-content | strikeDodge, press |  |
| 101192 | The Meddling of Semsith | Political Action | has-content | modifyStealth |  |
| 101194 | Mehemet of the Ahl-i-Batin | Ally | fixed |  | fixed (0.12.19) |
| 101196 | Meld with the Land | Combat | fixed | strikeCombatEnds | fixed (0.12.04) |
| 101197 | Member of the Entourage | Ally | has-content | modifyIntercept |  |
| 101199 | Memory Rift | Action Modifier | has-content | modifyStealth, strikeCombatEnds, modifyStealth, strikeCombatEnds, modifyStealth, strikeCombatEnds |  |
| 101200 | Memory's Fading Glimpse | Action | has-content | actionStealth |  |
| 101201 | Mental Maze | Reaction | has-content | modifyIntercept |  |
| 101203 | Mercy for Seth | Combat | has-content | prevent, actionStealth |  |
| 101205 | Mesmerize | Action | has-content | actionStealth |  |
| 101206 | Mesu Bedshet | Action | has-content | actionStealth |  |
| 101207 | Metro Underground | Master | empty |  |  |
| 101208 | Might of the Camarilla | Political Action | empty |  |  |
| 101210 | Millicent Smith, Puritan Vampire Hunter | Master | empty |  |  |
| 101212 | Mind of a Child | Action | has-content | actionStealth |  |
| 101213 | Mind of a Killer | Action | has-content | prevent, addStrength, actionStealth |  |
| 101214 | Mind of the Wilds | Action Modifier | fixed | modifyStealth, modifyStealth, strikeCombatEnds, modifyStealth, modifyStealth, strikeCombatEnds | fixed (0.12.06) |
| 101216 | Mind Tricks | Action Modifier | fixed | modifyStealth, modifyStealth, press | fixed (0.12.06) |
| 101218 | Ministry | Reaction | has-content | modifyIntercept |  |
| 101220 | Minor Curse | Action | has-content | actionStealth |  |
| 101222 | Mirror Image | Action Modifier/Combat | has-content | modifyStealth, strikeCombatEnds |  |
| 101224 | Mirror's Visage | Action Modifier | has-content | modifyStealth |  |
| 101226 | The Missing Voice | Action Modifier | fixed | modifyStealth, modifyStealth | fixed (0.12.06) |
| 101227 | Mistaken Identity | Reaction | has-content | modifyIntercept |  |
| 101228 | Mistrust | Master | empty |  |  |
| 101231 | Moise Kasavubu | Ally | has-content | actionStealth |  |
| 101232 | Mokolé Blood | Equipment | empty |  |  |
| 101233 | The Mole | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept |  |
| 101234 | Mole's Tunneling | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101236 | Momentary Delay | Action Modifier | has-content | press |  |
| 101240 | Monocle of Clarity | Equipment | empty |  |  |
| 101241 | Monomancy | Action | has-content | actionStealth |  |
| 101244 | Morphean Blow | Combat | has-content | strikeCombatEnds, strikeCombatEnds |  |
| 101245 | Mouthpiece | Action Modifier | has-content | modifyBleed |  |
| 101247 | Movement of the Slow Body | Action | has-content | actionStealth |  |
| 101248 | Mozambique Allure | Action | has-content | actionStealth |  |
| 101251 | Mummify | Combat | has-content | strikeCombatEnds |  |
| 101253 | Mundane | Master | empty |  |  |
| 101255 | Muricia's Call | Action | has-content | modifyStealth, modifyStealth |  |
| 101257 | Muse of Flame | Action | has-content | actionStealth |  |
| 101258 | Mustajib | Action | has-content | actionStealth |  |
| 101260 | My Kin Against the World | Political Action | empty |  |  |
| 101261 | Mylan Horseed | Ally | fixed | strikeDodge, actionStealth | fixed (0.12.18) |
| 101263 | The Name Forgotten | Action | has-content | modifyStealth |  |
| 101264 | Nar-Sheptha | Retainer | shell |  |  |
| 101266 | National Guard Support | Political Action | has-content | modifyStealth |  |
| 101269 | Neebi | Combat | fixed | maneuver | fixed (0.12.05) |
| 101270 | Neighborhood Watch Commander | Ally | fixed |  | fixed (0.12.18) |
| 101272 | Nephandus | Ally | fixed |  | fixed (0.12.17) |
| 101275 | Netwar | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept |  |
| 101276 | Neutral Guard | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101278 | New in Town | Master | empty |  |  |
| 101281 | New Moon Sigil | Action | has-content | modifyStealth, modifyStealth, actionStealth |  |
| 101282 | Ni Dieu ni Maître | Action Modifier | has-content | modifyStealth, addStrength, modifyStealth, addStrength, modifyStealth, addStrength |  |
| 101283 | Night Moves | Action | has-content | actionStealth |  |
| 101284 | Nightmare Curse | Action | has-content | actionStealth, actionStealth |  |
| 101285 | Nightmares upon Nightmares | Event | has-content |  |  |
| 101286 | Nightshades | Action Modifier | has-content | modifyStealth |  |
| 101287 | Nightstick | Equipment | has-content | prevent |  |
| 101289 | Nkishi | Equipment | empty |  |  |
| 101290 | No Confidence | Action Modifier | has-content | modifyStealth |  |
| 101291 | No Secrets From the Magaji | Action | has-content | modifyIntercept, actionStealth |  |
| 101293 | Nocturn | Ally | has-content |  |  |
| 101294 | Nocturn Theater | Master | empty |  |  |
| 101295 | Nod | Master | empty |  |  |
| 101296 | Nose of the Hound | Action | has-content | modifyStealth, actionStealth, modifyStealth, actionStealth |  |
| 101297 | Nosferatu Bestial | Action | has-content | actionStealth |  |
| 101298 | Nosferatu Hosting | Master | empty |  |  |
| 101299 | Nosferatu Justicar | Political Action | has-content |  |  |
| 101300 | Nosferatu Kingdom | Master | empty |  |  |
| 101301 | Nosferatu Performance Art | Action | has-content | modifyStealth |  |
| 101304 | Notorious Brutality | Action Modifier | has-content | modifyStealth |  |
| 101306 | NSA Trio | Event | empty |  |  |
| 101307 | The Oath | Combat/Reaction | has-content | modifyIntercept |  |
| 101308 | Oath of Loyalty | Master | empty |  |  |
| 101311 | Obsession | Master | empty |  |  |
| 101313 | Occlusion | Action Modifier/Combat | has-content | modifyStealth, strikeDodge |  |
| 101314 | Octopod | Combat | has-content | additionalStrike |  |
| 101315 | Of Noble Blood | Action | has-content | actionStealth |  |
| 101316 | Off Kilter | Action | has-content | actionStealth |  |
| 101317 | Ohoyo Hopoksia (Bastet) | Ally | has-content |  |  |
| 101319 | Olid Loa | Combat | has-content | maneuver, press |  |
| 101322 | Open Dossier | Reaction | has-content | modifyIntercept |  |
| 101325 | Ophidian Gaze | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101327 | Oppugnant Night | Action | has-content | actionStealth |  |
| 101328 | Orb of Ulain | Equipment | empty |  |  |
| 101329 | Order of Hermes Cabal | Ally | fixed |  | fixed (0.12.17) |
| 101330 | Orgy of Blood | Combat | has-content | maneuver |  |
| 101331 | Orun | Master | has-content |  |  |
| 101332 | Osebo Kholo | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 101333 | Ossian | Ally | has-content | modifyStealth, maneuver |  |
| 101334 | Oubliette | Combat | fixed | strikeCombatEnds | fixed (0.12.04) |
| 101335 | Out of Control | Master | empty |  |  |
| 101336 | Out of the Frying Pan | Master | empty |  |  |
| 101338 | Outside the Hourglass | Combat | fixed | strikeDodge, strikeDodge, maneuver, roundDamage | fixed (0.12.10) |
| 101339 | Overseer | Political Action | has-content |  |  |
| 101344 | Palace Hunting Ground | Master | empty |  |  |
| 101345 | Palatial Estate | Equipment | fixed |  | fixed (0.12.13) |
| 101346 | Palla Grande | Master | has-content | modifyBleed |  |
| 101347 | Pallid | Master | has-content | modifyIntercept |  |
| 101348 | Panacea | Action | has-content | actionStealth, actionStealth |  |
| 101349 | Pandora's Whisper | Action | has-content | actionStealth, actionStealth |  |
| 101351 | Paragon | Master | empty |  |  |
| 101352 | Paris Opera House | Master | has-content | modifyStealth |  |
| 101355 | The Parthenon | Master | empty |  |  |
| 101356 | Passion | Action | has-content | modifyStealth |  |
| 101357 | Patagia: Flaps Allowing Limited Flight | Action | has-content | modifyStealth, actionStealth |  |
| 101358 | The Path of Blood | Master | has-content | prevent |  |
| 101359 | The Path of Bone | Master | has-content | prevent |  |
| 101360 | Path of Death and the Soul | Master | empty |  |  |
| 101361 | Path of Evil Revelations | Master | has-content | prevent |  |
| 101362 | The Path of Harmony | Master | has-content | prevent |  |
| 101363 | The Path of Lilith | Master | empty |  |  |
| 101367 | The Path of Retribution | Master | has-content | prevent |  |
| 101368 | The Path of Service | Master | has-content | prevent |  |
| 101369 | The Path of Tears | Master | has-content | gainPool |  |
| 101370 | The Path of the Feral Heart | Master | has-content | prevent |  |
| 101371 | The Path of the Scorched Heart | Action | has-content | actionStealth |  |
| 101372 | Path of the Void | Master | has-content | modifyStealth |  |
| 101374 | Patrol | Reaction | has-content | modifyIntercept |  |
| 101375 | Patronage | Action | has-content | actionStealth |  |
| 101377 | Patsy | Political Action | empty |  |  |
| 101378 | Patterns in the Chaos | Action Modifier | has-content | modifyStealth |  |
| 101379 | The Peace of Khetamon | Political Action | empty |  |  |
| 101381 | Peacemaker | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101383 | Pentex™ Loves You! | Master | has-content | modifyBleed |  |
| 101385 | Père Lachaise, France | Master | empty |  |  |
| 101386 | Perfect Clarity | Action Modifier | has-content | modifyStealth |  |
| 101389 | Permanency | Action Modifier | has-content | modifyStealth |  |
| 101392 | Persistent Echo | Action | has-content | actionStealth, actionStealth |  |
| 101393 | Persona Non Grata | Political Action | empty |  |  |
| 101395 | Personal Scourge | Combat | has-content | press, prevent |  |
| 101396 | Petra Resonance | Action | has-content | actionStealth |  |
| 101397 | Phantom Speaker | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101398 | Phased Motion Detector | Equipment | fixed | modifyIntercept | fixed (0.12.13) |
| 101399 | Phobia | Action | has-content | actionStealth |  |
| 101400 | Pier 13, Port of Baltimore | Equipment | empty |  |  |
| 101402 | Plasmic Form | Action Modifier/Combat | has-content | modifyStealth, strikeDodge |  |
| 101403 | Playing for Keeps | Master | empty |  |  |
| 101405 | Pocket Out of Time | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101407 | Poison the Well of Life | Action | has-content | actionStealth |  |
| 101408 | Poker | Equipment | empty |  |  |
| 101409 | Polaris Coach | Equipment | has-content | modifyStealth |  |
| 101410 | Police Department | Master | has-content | press |  |
| 101412 | Political Antagonist | Ally | fixed | modifyIntercept | fixed (0.12.18) |
| 101414 | Political Flux | Political Action | empty |  |  |
| 101416 | Political Seizure | Master | empty |  |  |
| 101418 | Political Struggle | Action | has-content | modifyStealth, actionStealth |  |
| 101419 | Ponticulus | Ally | fixed | modifyIntercept | fixed (0.12.18) |
| 101422 | The Portrait | Action | has-content | modifyBleed, modifyStealth |  |
| 101423 | Possession | Action | has-content | actionStealth |  |
| 101425 | Potio Martyrium | Action | has-content | actionStealth |  |
| 101426 | Pounce | Combat | has-content | strikeDodge, press |  |
| 101428 | Power of All | Reaction | has-content | modifyIntercept |  |
| 101429 | Power of One | Action Modifier | has-content | modifyBleed, modifyStealth, modifyBleed, modifyStealth, modifyBleed, modifyStealth |  |
| 101432 | Powerbase: Berlin | Master | has-content | modifyStealth, actionStealth |  |
| 101433 | Powerbase: Cape Verde | Master | has-content | modifyStealth |  |
| 101436 | Powerbase: Luanda | Master | has-content | modifyStealth |  |
| 101441 | Powerbase: Rome | Master | has-content | actionStealth |  |
| 101443 | Powerbase: Tshwane | Master | has-content |  |  |
| 101445 | Powerbase: Zürich | Master | has-content | actionStealth |  |
| 101446 | Praetorian Backer | Action | has-content | actionStealth |  |
| 101447 | Praxis Seizure: Amsterdam | Political Action | has-content | refPutInPlay |  |
| 101448 | Praxis Seizure: Athens | Political Action | has-content | refPutInPlay |  |
| 101449 | Praxis Seizure: Atlanta | Political Action | has-content | refPutInPlay |  |
| 101450 | Praxis Seizure: Barcelona | Political Action | has-content | refPutInPlay |  |
| 101451 | Praxis Seizure: Berlin | Political Action | has-content | refPutInPlay |  |
| 101452 | Praxis Seizure: Boston | Political Action | has-content | refPutInPlay |  |
| 101453 | Praxis Seizure: Brussels | Political Action | has-content | refPutInPlay |  |
| 101454 | Praxis Seizure: Cairo | Political Action | has-content | refPutInPlay |  |
| 101455 | Praxis Seizure: Chicago | Political Action | has-content | refPutInPlay |  |
| 101456 | Praxis Seizure: Cleveland | Political Action | has-content | refPutInPlay |  |
| 101457 | Praxis Seizure: Dallas | Political Action | has-content | refPutInPlay |  |
| 101458 | Praxis Seizure: Dublin | Political Action | has-content | refPutInPlay |  |
| 101459 | Praxis Seizure: Frankfurt | Political Action | has-content | refPutInPlay |  |
| 101460 | Praxis Seizure: Geneva | Political Action | has-content | refPutInPlay |  |
| 101461 | Praxis Seizure: Glasgow | Political Action | has-content | refPutInPlay |  |
| 101462 | Praxis Seizure: Houston | Political Action | has-content | refPutInPlay |  |
| 101463 | Praxis Seizure: Istanbul | Political Action | has-content | refPutInPlay |  |
| 101464 | Praxis Seizure: London | Political Action | has-content | refPutInPlay |  |
| 101465 | Praxis Seizure: Miami | Political Action | has-content | refPutInPlay |  |
| 101466 | Praxis Seizure: Monaco | Political Action | has-content | refPutInPlay |  |
| 101467 | Praxis Seizure: Paris | Political Action | has-content | refPutInPlay |  |
| 101468 | Praxis Seizure: Rome | Political Action | has-content | refPutInPlay |  |
| 101469 | Praxis Seizure: Seattle | Political Action | has-content | refPutInPlay |  |
| 101470 | Praxis Seizure: Stockholm | Political Action | has-content | refPutInPlay |  |
| 101471 | Praxis Seizure: Venice | Political Action | empty |  |  |
| 101472 | Praxis Seizure: Washington, D.C. | Political Action | has-content | refPutInPlay |  |
| 101473 | Praxis Solomon | Political Action | empty |  |  |
| 101474 | Precision | Action | has-content | actionStealth |  |
| 101477 | Predator's Communion | Reaction | has-content | modifyIntercept |  |
| 101478 | Predator's Mastery | Action Modifier | has-content | modifyBleed |  |
| 101479 | Predator's Transformation | Action Modifier/Combat | has-content | modifyStealth |  |
| 101481 | Pressing Flesh | Action | has-content | actionStealth |  |
| 101484 | Priestess of Sekhmet | Retainer | fixed | modifyBleed | fixed (0.12.15) |
| 101485 | Primal Instincts | Combat | has-content | strikeDodge |  |
| 101486 | Principia Discordia | Action | has-content | actionStealth, actionStealth, actionStealth |  |
| 101488 | Priority Shift | Action | has-content | actionStealth |  |
| 101489 | Prison of the Mind | Action | has-content | actionStealth |  |
| 101492 | Project | Power | has-content | maneuver |  |
| 101494 | Promise of 1528 | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 101496 | Propaganda of the Deed | Action Modifier | bespoke | afterResolutionAttach |  |
| 101497 | Prophecies of Gehenna | Master | empty |  |  |
| 101499 | Protect Thine Own | Political Action | empty |  |  |
| 101500 | Protected Resources | Master | empty |  |  |
| 101503 | Provision of the Silsila | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 101504 | Proxy Kissed | Master | empty |  |  |
| 101505 | Psalm of the Damned | Action Modifier | has-content | modifyBleed, modifyBleed |  |
| 101506 | Pseudo-Blindness | Reaction | has-content | modifyIntercept |  |
| 101508 | Psychic Assault | Combat | fixed | maneuver | fixed (0.12.04) |
| 101509 | Psychic Projection | Action | has-content | modifyIntercept, actionStealth |  |
| 101510 | Psychic Veil | Action | has-content | modifyStealth |  |
| 101511 | Psychomachia | Action Modifier | has-content | prevent, prevent |  |
| 101512 | Public Enemy | Action | has-content | actionStealth |  |
| 101514 | Public Vilification | Political Action | empty |  |  |
| 101515 | Pulled Fangs | Combat | has-content | actionStealth |  |
| 101517 | Pulse of the Canaille | Action | has-content | modifyBleed, actionStealth |  |
| 101518 | Punish | Action/Combat | has-content | actionStealth |  |
| 101519 | Puppeteer | Ally | has-content |  |  |
| 101520 | Purchase Pact | Master | has-content | modifyStealth |  |
| 101521 | Purification | Action/Reaction | has-content | actionStealth |  |
| 101522 | Purity of the Beast | Action | has-content | actionStealth |  |
| 101526 | Putrescent Servitude | Action | has-content | actionStealth |  |
| 101531 | Quicken Sight | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept, modifyIntercept |  |
| 101533 | Quicksilver Contemplation | Action Modifier/Reaction | has-content | modifyBleed, modifyIntercept, modifyBleed, modifyIntercept |  |
| 101538 | Raking Talons | Combat | fixed | maneuver | fixed (0.12.04) |
| 101539 | Rampage | Action | has-content | actionStealth |  |
| 101540 | Random Patterns | Action Modifier/Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101543 | Rapid Healing | Action | has-content | actionStealth |  |
| 101546 | Rastacourere | Action | has-content | actionStealth |  |
| 101548 | Ravager | Master | empty |  |  |
| 101549 | Rave | Action | has-content | actionStealth |  |
| 101551 | Ravnos Acceptance | Political Action | empty |  |  |
| 101554 | Raw Recruit | Action | has-content | actionStealth |  |
| 101555 | Rayzeel's Song | Action | has-content | modifyBleed, actionStealth, modifyBleed, actionStealth |  |
| 101556 | Razor Bat | Retainer | fixed | modifyIntercept | fixed (0.12.15) |
| 101557 | React with Conviction | Conviction | has-content | maneuver |  |
| 101559 | Read the Winds | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101560 | Reality | Action | has-content | actionStealth |  |
| 101561 | Reality Mirror | Combat | has-content | maneuver |  |
| 101562 | The Realm of the Black Sun | Master | has-content | gainPool |  |
| 101563 | Reanimated Corpse | Ally | has-content |  |  |
| 101565 | Rebirth | Action Modifier | has-content | modifyStealth |  |
| 101568 | Recruiting Party | Action | has-content | actionStealth |  |
| 101569 | Recruitment | Master | empty |  |  |
| 101570 | Recruitment Exercise | Action | has-content | actionStealth |  |
| 101571 | Recure of the Homeland | Action | has-content | actionStealth |  |
| 101572 | Recurring Contemplation | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101573 | Red Herring | Action Modifier | has-content | modifyStealth |  |
| 101574 | Red List | Action | has-content | blockRestriction, actionMarkRedList |  |
| 101575 | The Red Question | Action Modifier | has-content | modifyStealth |  |
| 101576 | Redcap Wilder | Retainer | shell |  |  |
| 101579 | Redistribution | Action | has-content | actionStealth |  |
| 101580 | Redline | Master | has-content | modifyStealth, press |  |
| 101581 | Reform Body | Combat/Reaction | has-content | modifyIntercept |  |
| 101582 | Reformation | Action | has-content | actionStealth, actionStealth, actionStealth |  |
| 101584 | Regarhagan's Hold | Master | empty |  |  |
| 101585 | Regeneration | Action | has-content | actionStealth |  |
| 101586 | Regenerative Blood | Master | empty |  |  |
| 101589 | Reindoctrination | Action | has-content | actionStealth |  |
| 101590 | Reinforcements | Political Action | empty |  |  |
| 101592 | Rejuvenate | Power | has-content | actionStealth |  |
| 101593 | Release of the Shackled Soul | Action | has-content | modifyStealth |  |
| 101596 | Reliquary: Akunanse Remains | Equipment | has-content | modifyBleed |  |
| 101597 | Reliquary: Biague | Equipment | empty |  |  |
| 101598 | Reliquary: Shango Remains | Equipment | empty |  |  |
| 101599 | Reliquary: Trinket | Equipment | has-content | actionStealth |  |
| 101600 | Remnant of the Endless Storm | Ally | fixed | addStrength | fixed (0.12.17) |
| 101601 | Remover | Master | has-content | modifyStealth |  |
| 101602 | Renegade Garou | Ally | fixed | modifyStealth, additionalStrike, maneuver | fixed (0.12.17) |
| 101603 | Renewed Vigor | Action | has-content | actionStealth, actionStealth |  |
| 101604 | Repair the Undead Flesh | Action | has-content | actionStealth |  |
| 101606 | Repulsion | Action Modifier | has-content | modifyStealth, modifyStealth, modifyStealth, modifyStealth |  |
| 101607 | Research | Master | empty |  |  |
| 101609 | Resilient Mind | Action | has-content | actionStealth |  |
| 101611 | Respire | Power | has-content | actionStealth |  |
| 101615 | Restructure | Action | has-content | actionStealth |  |
| 101616 | Resume the Coil | Action | has-content | actionStealth |  |
| 101617 | Resurrection | Action | has-content | actionStealth, actionStealth |  |
| 101618 | Retain the Quick Blood | Action | has-content | actionStealth, actionStealth |  |
| 101619 | Retribution | Master | has-content | prevent |  |
| 101620 | The Return to Innocence | Action | has-content | actionStealth |  |
| 101621 | Reunion Kamut | Action | has-content | actionStealth |  |
| 101622 | Revelation of Desire | Action Modifier | has-content | modifyBleed |  |
| 101623 | Revelation of Despair | Reaction | has-content | modifyIntercept |  |
| 101624 | Revelation of Ecstasy | Action | has-content | actionStealth |  |
| 101625 | Revelation of the Sire | Action | has-content | actionStealth |  |
| 101626 | Revelation of Wrath | Combat | has-content | maneuver |  |
| 101629 | Reversal of Fortunes | Political Action | empty |  |  |
| 101630 | Revocation of Tyre | Political Action | empty |  |  |
| 101633 | Rewind Time | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101634 | Riddle Phantastique | Action | has-content | actionStealth |  |
| 101635 | Righteous Aura | Combat | has-content | modifyBleed |  |
| 101637 | Riposte | Combat | fixed | strikeCombatEnds | fixed (0.12.04) |
| 101638 | Rise of the Fallen | Action | has-content | actionStealth |  |
| 101639 | Rise of the Nephtali | Event | empty |  |  |
| 101641 | Ritual Challenge | Action | has-content | addStrength, actionStealth |  |
| 101642 | Ritual of the Bitter Rose | Action Modifier/Combat | has-content | modifyStealth |  |
| 101643 | Ritual Scalpel | Equipment | has-content | prevent |  |
| 101645 | Rock Cat | Ally | fixed | press | fixed (0.12.17) |
| 101646 | Rockheart | Combat | has-content | strikeDodge, prevent, strikeDodge, prevent |  |
| 101648 | Roll | Combat | has-content | maneuver |  |
| 101651 | Rooftop Shadow | Reaction | fixed | modifyIntercept | fixed (0.12.08) |
| 101652 | Root of Vitality | Action | has-content | actionStealth |  |
| 101653 | The Rose Foundation | Master | empty |  |  |
| 101654 | Rötschreck | Master | has-content | strikeCombatEnds |  |
| 101655 | Rowan Ring | Equipment | empty |  |  |
| 101657 | Rubicon | Action | has-content | actionStealth |  |
| 101658 | Ruins of Ceoris | Equipment | has-content | maneuver, press |  |
| 101659 | Ruins of Charizel | Master | empty |  |  |
| 101660 | Ruins of Villers Abbey, Belgium | Equipment | empty |  |  |
| 101661 | Rumble | Action | has-content | actionStealth |  |
| 101663 | Rumors of Gehenna | Political Action | has-content | modifyStealth |  |
| 101666 | Sabbat Inquisitor | Political Action | has-content | modifyBleed, modifyStealth |  |
| 101668 | Sabbat Threat | Political Action | empty |  |  |
| 101672 | Sacrificial Lamb | Action | has-content | actionStealth |  |
| 101673 | Safe Passage | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101674 | Salt of Thoth | Reaction | has-content | modifyIntercept |  |
| 101675 | Samuel Haight | Ally | has-content | modifyBleed, modifyStealth |  |
| 101676 | San Lorenzo de El Escorial, Spain | Equipment | has-content | modifyStealth |  |
| 101677 | San Nicolás de los Servitas | Equipment | has-content | prevent |  |
| 101679 | Sanguine Entrapment | Combat | fixed | barOpposingStrike, barOpposingStrike | fixed (0.12.03) |
| 101680 | Sanguine Instruction | Action | has-content | actionStealth |  |
| 101681 | The Sargon Fragment | Equipment | empty |  |  |
| 101683 | Savannah Runner | Reaction | has-content | modifyIntercept |  |
| 101684 | Save Face | Combat | has-content | press, strikeCombatEnds |  |
| 101687 | Scapelli, The Family "Mechanic" | Ally | fixed | press | fixed (0.12.17) |
| 101688 | Scarlet Lore | Action | has-content | modifyStealth, actionStealth, modifyStealth, actionStealth |  |
| 101690 | SchreckNET | Action | has-content | actionStealth |  |
| 101691 | Scobax | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101694 | Scorpion's Touch | Combat | has-content | actionStealth |  |
| 101697 | Scourge of the Enochians | Event | empty |  |  |
| 101700 | Scrounging | Action | has-content | actionStealth |  |
| 101701 | Scry the Hearthstone | Reaction | has-content | modifyIntercept, modifyIntercept, modifyIntercept, modifyIntercept |  |
| 101702 | Scrying of Secrets | Action Modifier | has-content | modifyStealth |  |
| 101703 | Seal of Veddartha | Equipment | has-content | modifyBleed |  |
| 101704 | Seattle Committee | Master | empty |  |  |
| 101705 | Second Sight | Conviction | has-content | modifyIntercept |  |
| 101707 | Secret Horde | Master | has-content | gainPool |  |
| 101708 | The Secret Library of Alexandria | Master | empty |  |  |
| 101709 | The Secret Must Be Kept | Political Action | empty |  |  |
| 101710 | Secret Passage | Master | empty |  |  |
| 101713 | Seeds of Corruption | Action | has-content | actionStealth |  |
| 101714 | Selective Silence | Combat | fixed | maneuver | fixed (0.12.04) |
| 101716 | Sense Death | Action | has-content | modifyStealth, press, actionStealth, modifyStealth, press, actionStealth |  |
| 101718 | Sense the Sin | Action Modifier/Reaction | has-content | modifyBleed, modifyIntercept, modifyBleed, modifyIntercept |  |
| 101719 | Sense Vibrations | Master | empty |  |  |
| 101720 | Sense Vitality | Action | has-content | actionStealth, actionStealth |  |
| 101721 | Sensory Deprivation | Action | has-content | actionStealth |  |
| 101722 | Sensory Overload | Action | has-content | actionStealth |  |
| 101723 | Seraph | Political Action | empty |  |  |
| 101724 | Seraph's Second | Action Modifier | fixed | modifyStealth | fixed (0.12.08) |
| 101725 | Serenading the Kami | Action Modifier | has-content | actorCombatRider, actorCombatRider |  |
| 101726 | Sermon of Caine | Master | empty |  |  |
| 101730 | Set's Call | Reaction | has-content | modifyIntercept |  |
| 101731 | Set's Curse | Action | has-content | actionStealth |  |
| 101732 | Shaal Fragment | Equipment | empty |  |  |
| 101733 | Shackles of Enkidu | Equipment | has-content | strikeCombatEnds |  |
| 101734 | Shade | Retainer | fixed |  | fixed (0.12.15) |
| 101735 | Shadow Body | Combat | fixed | strikeCombatEnds | fixed (0.12.04) |
| 101737 | Shadow Court Satyr | Ally | has-content |  |  |
| 101738 | Shadow Feint | Combat | fixed | strikeDodge, strikeDodge | fixed (0.12.04) |
| 101739 | Shadow of Taint | Action | has-content | modifyStealth, modifyStealth |  |
| 101740 | Shadow of the Beast | Action | has-content | modifyStealth, press |  |
| 101742 | Shadow Parasite | Combat | fixed | strikeDamage, strikeDamage | fixed (0.12.10) |
| 101743 | Shadow Play | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101744 | Shadow Step | Combat | fixed | maneuver | fixed (0.12.04) |
| 101745 | Shadow Strike | Combat | fixed | strikeHandBonus, strikeHandBonus | fixed (0.12.10) |
| 101746 | Shadow Twin | Action | has-content | prevent, actionStealth |  |
| 101747 | Shadowed Eyes | Action | has-content | actionStealth, actionStealth |  |
| 101748 | Shakar | Master | empty |  |  |
| 101749 | Shakar: the Hunt | Master | has-content | modifyStealth |  |
| 101750 | Shaman | Retainer | has-content | modifyStealth, modifyIntercept |  |
| 101751 | Shambling Hordes | Ally | has-content | addStrength |  |
| 101752 | Shame | Power | has-content | strikeCombatEnds |  |
| 101755 | Shared Nightmare | Action | has-content | actionStealth |  |
| 101757 | Shatter the Gate | Action | has-content | actionStealth |  |
| 101758 | Shattered Mirror | Reaction | has-content | modifyIntercept |  |
| 101759 | Shattering | Action | has-content | prevent, actionStealth, prevent, actionStealth, prevent, actionStealth |  |
| 101761 | Shattering Crescendo | Action | has-content | prevent, prevent |  |
| 101762 | Sheepdog | Action | has-content | actionStealth |  |
| 101763 | Shell Break | Action | has-content | modifyBleed, modifyIntercept |  |
| 101764 | Shell Game | Action Modifier | has-content | modifyStealth |  |
| 101765 | Shepherd's Innocence | Action | has-content | actionStealth |  |
| 101766 | Shilmulo Deception | Reaction | has-content | modifyIntercept |  |
| 101768 | Shock Troops | Master | bespoke |  |  |
| 101770 | Shotgun Ritual | Combat | has-content | press |  |
| 101771 | Shoulder Drop | Combat | has-content | press |  |
| 101773 | Shroud Mastery | Action Modifier | has-content | modifyStealth |  |
| 101774 | Shroud of Absence | Action Modifier | fixed | modifyStealth, strikeCombatEnds, modifyStealth, strikeCombatEnds | fixed (0.12.06) |
| 101775 | Shroud of Night | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101776 | Shroudsight | Action Modifier | has-content | modifyStealth |  |
| 101777 | Sibyl's Tongue | Action | has-content | actionStealth |  |
| 101782 | Silence of Death | Combat | fixed | maneuver | fixed (0.12.04) |
| 101783 | Sins of the Cauchemar | Reaction | has-content | modifyIntercept |  |
| 101784 | Siphon | Action | has-content | actionStealth |  |
| 101785 | Sire's Index Finger | Equipment | empty |  |  |
| 101786 | Siren's Lure | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101787 | Sires Command, Childer Inherit | Action | has-content | actionStealth |  |
| 101788 | Sixth Tradition: Destruction | Action | has-content | actionStealth |  |
| 101789 | Skaald | Action | has-content | modifyStealth, actionStealth |  |
| 101793 | Skin of the Adder | Combat | fixed | prevent | fixed (0.12.04) |
| 101794 | Skin of the Chameleon | Action Modifier | fixed | modifyStealth, modifyStealth, press, modifyStealth, modifyStealth, press | fixed (0.12.06) |
| 101795 | Skin Trap | Combat | has-content | strikeDodge |  |
| 101796 | Skullduggery | Action | has-content | modifyBleed, modifyStealth, modifyStealth, modifyBleed, modifyStealth, modifyStealth, modifyBleed, modifyStealth, modifyStealth |  |
| 101797 | Slake the Thirst | Action Modifier/Combat | has-content | modifyStealth |  |
| 101800 | The Slaughterhouse | Master | empty |  |  |
| 101803 | Sleep of Reason | Action | has-content | actionStealth |  |
| 101804 | Sleep Unseen | Action Modifier | has-content | modifyStealth |  |
| 101806 | Sleight of Hand | Action | has-content | actionStealth |  |
| 101809 | Smash and Grab | Action | has-content | modifyBleed, actionStealth, modifyBleed, actionStealth, modifyBleed, actionStealth |  |
| 101810 | Smear Campaign | Master | has-content |  |  |
| 101812 | Smite | Combat | fixed | strikeDodge | fixed (0.12.05) |
| 101813 | Smoke and Mirrors | Action Modifier | fixed | modifyStealth, modifyStealth, modifyStealth, modifyStealth, modifyStealth, modifyStealth | fixed (0.12.06) |
| 101815 | Snipe Hunt | Political Action | empty |  |  |
| 101818 | Soar | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 101821 | Society Hunting Ground | Master | has-content |  |  |
| 101826 | Song of Pan | Action | has-content | modifyBleed, prevent, actionStealth |  |
| 101828 | Songs of the Distant Vitae | Action | has-content | modifyBleed, actionStealth |  |
| 101830 | Soul Decoration | Action | has-content | actionStealth, actionStealth |  |
| 101831 | Soul Feasting | Action | has-content | actionStealth |  |
| 101832 | Soul Gem of Etrius | Equipment | empty |  |  |
| 101833 | Soul of the Earth | Action | has-content | actionStealth |  |
| 101834 | Soul Painting | Action | has-content | modifyIntercept, actionStealth, modifyIntercept, actionStealth |  |
| 101835 | Soul Scan | Action | has-content | actionStealth |  |
| 101836 | Soul Stealing | Action Modifier/Combat | has-content | modifyStealth |  |
| 101837 | Sound of a Breaking Oath | Action/Reaction | has-content | prevent, actionStealth, prevent, actionStealth |  |
| 101838 | Sowing Dissension | Action | has-content | actionStealth |  |
| 101840 | Speak with Spirits | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101843 | Spectral Divination | Action Modifier/Reaction | has-content | modifyStealth, modifyIntercept |  |
| 101844 | Speed of Thought | Action | has-content | actionStealth |  |
| 101845 | Spell of Life | Action | has-content | actionStealth, putInPlayOnSuccess |  |
| 101846 | Spike-Thrower | Equipment | fixed |  | fixed (0.12.09) |
| 101848 | Spirit Marionette | Action | has-content | actionBleed, actionBleed, lockPreyMinion, actionStealth, takeControlOfMinion |  |
| 101849 | Spirit Summoning Chamber | Master | empty |  |  |
| 101851 | Spiritual Guidance | Combat | has-content | maneuver |  |
| 101852 | Spiritual Intervention | Combat | fixed | strikeDodge, strikeCombatEnds | fixed (0.12.04) |
| 101853 | Spiritual Protector | Retainer | shell |  |  |
| 101858 | Squirrel Balance | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101860 | Starshell Grenade Launcher | Equipment | has-content |  |  |
| 101861 | Starvation of Marena | Combat | fixed | strikeDamage, strikeDamage | fixed (0.12.10) |
| 101862 | Static Virtue | Master | has-content | placeOnVampire |  |
| 101863 | The Status Perfectus | Action | has-content | actionStealth |  |
| 101865 | Steal the Mind | Action | has-content | actionStealth, actionStealth |  |
| 101868 | Steam Tunnels | Master | empty |  |  |
| 101871 | Still the Mortal Flesh | Combat | fixed | maneuver, press | fixed (0.12.10) |
| 101873 | Stone Dog | Retainer | fixed |  | fixed (0.12.15) |
| 101874 | Stone Quills | Combat | fixed | maneuver, maneuver | fixed (0.12.04) |
| 101875 | Stone Travel | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101876 | Stonestrength | Combat | fixed | press, prevent, press, prevent | fixed (0.12.04) |
| 101878 | Storm Sewers | Master | empty |  |  |
| 101879 | Strained Vitae Supply | Master | has-content | modifyStealth |  |
| 101880 | Strange Day | Action Modifier | has-content | modifyStealth |  |
| 101881 | The Stranger Among Us | Master | empty |  |  |
| 101884 | Striga | Master | empty |  |  |
| 101885 | Strike at the True Flesh | Combat | has-content | maneuver |  |
| 101886 | Strike with Conviction | Conviction | has-content | modifyBleed |  |
| 101887 | Strix | Reaction | has-content | modifyIntercept |  |
| 101889 | Stutter-Step | Combat | has-content | strikeDodge, additionalStrike |  |
| 101890 | Subdued by the Blood | Master | empty |  |  |
| 101892 | Succubus | Ally | fixed | modifyBleed, modifyStealth | fixed (0.12.17) |
| 101893 | Succubus Club | Master | empty |  |  |
| 101894 | Succulent Vitae | Action Modifier | has-content | modifyStealth |  |
| 101895 | Sudario Refraction | Action | has-content | actionStealth |  |
| 101897 | Summon History | Action | has-content | variableBloodX, searchCostXOnVampire, variableBloodX, searchCryptForVampire |  |
| 101898 | Summon Soul | Action | has-content | actionStealth |  |
| 101900 | Summon the Abyss | Action | has-content | actionStealth |  |
| 101901 | Summon the Serpent | Action | has-content | actionStealth |  |
| 101902 | The Summoning | Action | has-content | actionStealth |  |
| 101903 | Sunrise Service | Action | has-content | actionStealth |  |
| 101904 | Sunset Strip, Hollywood | Master | has-content | modifyStealth |  |
| 101906 | Supernatural Resistance | Combat/Reaction | has-content | modifyIntercept |  |
| 101908 | Surge | Power | has-content | prevent |  |
| 101910 | Survivalist | Ally | fixed |  | fixed (0.12.18) |
| 101911 | Suspension of Disbelief | Action | has-content | modifyBleed |  |
| 101912 | Svadharma | Master | empty |  |  |
| 101914 | Swarm | Retainer | has-content | modifyStealth |  |
| 101915 | Sweeper | Political Action | empty |  |  |
| 101916 | Swiftness of the Stag | Action Modifier/Combat | has-content | modifyStealth, modifyStealth, press, modifyStealth, modifyStealth, press |  |
| 101917 | Swiss Cut | Master | has-content | gainPool |  |
| 101918 | Swoop | Combat | has-content | maneuver, addStrength |  |
| 101919 | Sword of Judgment | Equipment | fixed | additionalStrike | fixed (0.12.09) |
| 101920 | Sword of Nuln | Equipment | empty |  |  |
| 101922 | Sword of Troile | Equipment | fixed |  | fixed (0.12.09) |
| 101924 | Tabriz Assembly | Master | bespoke |  |  |
| 101925 | Tainted Spring | Action Modifier | has-content | addStrength |  |
| 101927 | Tajdid | Master | has-content | liftBloodCurseDiablerieBar |  |
| 101928 | Taking the Skin: Minion | Action Modifier/Combat | has-content | modifyBleed, modifyStealth |  |
| 101929 | Taking the Skin: Vulture | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 101930 | Talaq, The Immortal | Ally | fixed |  | fixed (0.12.17) |
| 101931 | Talbot's Chainsaw | Equipment | has-content |  |  |
| 101932 | Talith | Equipment | empty |  |  |
| 101933 | Talons of the Dead | Master | empty |  |  |
| 101934 | Taming the Beast | Combat | has-content | press |  |
| 101935 | Tangle Atropos' Hand | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 101936 | Tapestry of Blood | Equipment | has-content | actionStealth |  |
| 101937 | Tara, The Hollow One | Ally | fixed |  | fixed (0.12.19) |
| 101941 | Target Retainer | Combat | has-content | maneuver |  |
| 101944 | Taste of Death | Combat | fixed | strikeDamage, strikeDamage | fixed (0.12.10) |
| 101946 | Tattoo Signal | Action | has-content | actionStealth |  |
| 101947 | Taunt the Caged Beast | Action | has-content | modifyStealth |  |
| 101953 | Temple Hunting Ground | Master | has-content |  |  |
| 101954 | Temptation | Action | has-content | actionStealth |  |
| 101956 | Tend the Flock | Master | empty |  |  |
| 101957 | Tenebrous Form | Action Modifier | fixed | modifyStealth | fixed (0.12.06) |
| 101959 | Terra Incognita | Reaction | has-content | modifyIntercept |  |
| 101961 | Terrorists | Ally | fixed | actionStealth | fixed (0.12.19) |
| 101962 | The Textbook Damnation | Equipment | empty |  |  |
| 101964 | Thanks for the Donation | Action | has-content | actionStealth |  |
| 101967 | Their Master's Voice | Reaction | has-content | modifyIntercept |  |
| 101969 | Thicker than Blood | Master | empty |  |  |
| 101970 | Thin Blood | Combat | fixed | maneuver | fixed (0.12.04) |
| 101971 | Thin-Blooded Seer | Action | has-content | actionStealth |  |
| 101975 | Those Who Endure Judge | Action Modifier | has-content | modifyStealth |  |
| 101976 | Thoughts Betrayed | Combat | fixed | maneuver | fixed (0.12.05) |
| 101977 | Threading the Path of Orpheus | Action | has-content | actionStealth |  |
| 101979 | Three's a Crowd | Combat | has-content | press |  |
| 101981 | Thrones Crumble | Action | has-content | actionStealth |  |
| 101985 | Tinglestripe | Equipment | empty |  |  |
| 101988 | Tongue of the Serpent | Combat | fixed | strikeStealBlood, strikeStealBlood | fixed (0.12.10) |
| 101990 | Toreador Justicar | Political Action | has-content |  |  |
| 101992 | Torment the Soul | Combat | fixed | strikeDamage, strikeDamage | fixed (0.12.10) |
| 101996 | Tortured Confession | Combat | has-content | strikeCombatEnds |  |
| 101997 | Total Insanity | Action | has-content | actionStealth |  |
| 101998 | Touch of Clarity | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 102000 | Tourette's Voice | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 102001 | Tower of London | Master | has-content | gainPool |  |
| 102003 | Tracker's Mark | Combat | has-content | modifyIntercept, actionStealth |  |
| 102004 | Tradition Upheld | Political Action | empty |  |  |
| 102006 | Tragic Love Affair | Master | empty |  |  |
| 102007 | Trainer | Action | has-content | actionStealth |  |
| 102008 | Tranquility | Combat | has-content | press |  |
| 102009 | Transcendent Laibon | Master | empty |  |  |
| 102011 | Transfusion | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 102012 | Trap | Combat | has-content | press |  |
| 102013 | Travelers Obey the Tenets | Action | has-content | prevent, actionStealth |  |
| 102016 | Treat the Sick Mind | Action/Reaction | has-content | modifyStealth, modifyStealth |  |
| 102017 | The Treatment | Master | has-content | prevent |  |
| 102018 | Treaty of Laibach | Master | empty |  |  |
| 102020 | Tremere Convocation | Master | has-content | modifyStealth |  |
| 102021 | Tremere Justicar | Political Action | has-content |  |  |
| 102024 | The Trick of the Danya | Action | has-content | actionStealth |  |
| 102025 | Triole's Revenge | Action | has-content | actionStealth |  |
| 102026 | Trochomancy | Action Modifier | has-content | modifyBleed, modifyBleed |  |
| 102027 | Trophy: Chosen | Master | empty |  |  |
| 102028 | Trophy: Clan Respect | Master | empty |  |  |
| 102029 | Trophy: Diablerie | Master | bespoke |  |  |
| 102030 | Trophy: Discipline | Master | empty |  |  |
| 102031 | Trophy: Domain | Master | has-content | modifyIntercept |  |
| 102032 | Trophy: Hunting Ground | Master | empty |  |  |
| 102033 | Trophy: Library | Master | empty |  |  |
| 102034 | Trophy: No Questions | Master | empty |  |  |
| 102035 | Trophy: Progeny | Master | empty |  |  |
| 102036 | Trophy: Retainers | Master | bespoke |  |  |
| 102037 | Trophy: Revered | Master | has-content | modifyBleed |  |
| 102038 | Trophy: Safe Passage | Master | empty |  |  |
| 102039 | Trophy: Wealth | Master | has-content |  |  |
| 102040 | True Faith | Master | empty |  |  |
| 102042 | Trumped-Up Charges | Political Action | has-content | modifyStealth |  |
| 102043 | Truth in Ink | Reaction | fixed | modifyIntercept | fixed (0.12.06) |
| 102044 | Truth of a Thousand Lies | Action Modifier | fixed | modifyBleed | fixed (0.12.08) |
| 102045 | Truth of Blood | Action | has-content | modifyBleed, modifyBleed |  |
| 102047 | Tunnel Runner | Ally | has-content | modifyStealth |  |
| 102049 | Twilight Camp | Master | empty |  |  |
| 102050 | Twisted Forest | Master | has-content | modifyStealth |  |
| 102053 | Tye Cooper | Ally | has-content |  |  |
| 102055 | Unacceptable Appearance | Master | empty |  |  |
| 102056 | Unburdening the Bestial Soul | Action | has-content | actionStealth, actionStealth |  |
| 102057 | The Uncoiling | Event | empty |  |  |
| 102058 | Uncontrollable Rage | Action Modifier | has-content | modifyStealth |  |
| 102062 | Under My Skin | Action Modifier | has-content | modifyStealth, modifyStealth |  |
| 102066 | Underworld Hunting Ground | Master | has-content |  |  |
| 102067 | Undue Influence | Action | has-content | actionStealth, actionStealth, actionStealth |  |
| 102069 | Undying Thirst | Reaction | has-content | modifyIntercept |  |
| 102070 | Unexpected Coalition | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 102073 | Unholy Radiance | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 102074 | Unity | Master | empty |  |  |
| 102075 | University Hunting Ground | Master | has-content |  |  |
| 102076 | Unleash Hell's Fury | Action | has-content | prevent, actionStealth |  |
| 102077 | Unleash the Hounds | Action Modifier | has-content | modifyBleed, modifyBleed |  |
| 102079 | The Unmasking | Event | has-content | modifyIntercept |  |
| 102081 | Unseen Hibernation | Reaction | has-content | modifyIntercept |  |
| 102082 | Unwholesome Bond | Action | bespoke | actionStealth, actionStealth |  |
| 102084 | Uptown Hunting Ground | Master | has-content |  |  |
| 102086 | Using the Advantage | Master | has-content | gainPool |  |
| 102088 | Vampiric Disease | Master | bespoke |  |  |
| 102091 | Vascular Explosion | Combat | fixed | prevent | fixed (0.12.04) |
| 102093 | Vaticination | Action | has-content | actionStealth |  |
| 102094 | Vaulderie | Action | has-content | actionStealth |  |
| 102095 | Veil of Darkness | Event | empty |  |  |
| 102096 | Veil of Silence | Reaction | has-content | strikeDodge |  |
| 102098 | Veiled Sight | Reaction | has-content | modifyIntercept |  |
| 102099 | Veles' Hunt | Political Action | empty |  |  |
| 102100 | Velvet Tongue | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 102101 | Vendetta | Reaction | has-content | addStrength |  |
| 102103 | Veneficti | Ally | has-content | modifyStealth |  |
| 102104 | Venenation | Action Modifier | has-content | modifyStealth |  |
| 102108 | Ventrue Directorate Assembly | Master | has-content | modifyStealth |  |
| 102110 | Ventrue Investment | Master | has-content | gainPool |  |
| 102111 | Ventrue Justicar | Political Action | has-content |  |  |
| 102115 | Vial of Garou Blood | Equipment | has-content | additionalStrike, addStrength |  |
| 102117 | Vicissitude Poisoning | Master | empty |  |  |
| 102118 | Victim of Habit | Action | has-content | actionStealth |  |
| 102119 | Vigil: The Thin Line | Master | has-content | modifyIntercept |  |
| 102120 | Vigilance | Power | has-content | maneuver |  |
| 102122 | Violation of Trust | Action | has-content | actionStealth |  |
| 102123 | Virolax Facility | Master | empty |  |  |
| 102124 | Virtuosa | Action Modifier | fixed | modifyBleed, modifyStealth, modifyBleed, modifyStealth | fixed (0.12.08) |
| 102125 | Visionquest | Action | has-content | actionStealth |  |
| 102128 | Vivienne Géroux | Ally | has-content |  |  |
| 102129 | Voice of Madness | Reaction | fixed | modifyIntercept | fixed (0.12.06) |
| 102130 | Voices of the Castle | Reaction | has-content | modifyIntercept, modifyIntercept |  |
| 102133 | Vox Senis | Master | empty |  |  |
| 102135 | Vulture's Buffet | Action | has-content | actionStealth, actionStealth |  |
| 102136 | Waiting Game | Event | empty |  |  |
| 102138 | Walk of Caine | Action Modifier | has-content | modifyStealth |  |
| 102141 | Walks-With-Might | Ally | fixed | modifyIntercept | fixed (0.12.17) |
| 102143 | Wanderer's Counsel | Action Modifier/Reaction | has-content | modifyIntercept |  |
| 102146 | Warding the Beast | Action | has-content | actionStealth, actionStealth |  |
| 102150 | Warzone Hunting Ground | Master | has-content |  |  |
| 102154 | Watch Commander | Reaction | has-content | modifyIntercept |  |
| 102155 | Watchtower: Chosen are Called | Master | has-content |  |  |
| 102156 | Watchtower: Four Ride Forth | Master | has-content |  |  |
| 102157 | Watchtower: Greatest Fall | Political Action | empty |  |  |
| 102158 | Watchtower: The Wolves Feed | Master | has-content | modifyStealth |  |
| 102160 | Wave of Insanity | Action | has-content | actionStealth |  |
| 102161 | Wave of Lethargy | Combat | has-content | maneuver, press |  |
| 102163 | Weakness | Combat | has-content | maneuver |  |
| 102165 | Web of Knives Recruit | Action | has-content | actionStealth |  |
| 102167 | Weeping Stone | Master | empty |  |  |
| 102168 | Weigh the Heart | Action Modifier | has-content | modifyBleed, modifyBleed |  |
| 102170 | Weirding Stone | Equipment | empty |  |  |
| 102172 | Well-Marked | Action | has-content | prevent, actionStealth |  |
| 102173 | Wendell Delburton | Ally | fixed | maneuver, prevent | fixed (0.12.17) |
| 102174 | Werewolf Pack | Ally | fixed |  | fixed (0.12.17) |
| 102175 | Whispers from the Dead | Action | has-content | actionStealth |  |
| 102177 | Whistling Up the Beast | Combat | has-content | maneuver, press |  |
| 102178 | White Nights Massacre | Event | empty |  |  |
| 102181 | The Wildebeest | Action | has-content | modifyStealth, addStrength, actionStealth |  |
| 102182 | Will of the Council | Action | has-content | actionStealth |  |
| 102183 | Will-o'-the-Wisp | Action Modifier | has-content | modifyStealth |  |
| 102184 | Winchester Mansion | Equipment | empty |  |  |
| 102186 | Winged Second | Reaction | has-content | strikeDodge, prevent |  |
| 102187 | Wise Spider | Action | has-content | actionStealth |  |
| 102191 | Wolf Companion | Retainer | fixed |  | fixed (0.12.15) |
| 102192 | Wooden Stake | Equipment | empty |  |  |
| 102193 | The World's a Canvas | Action | has-content | actionStealth, actionStealth, actionStealth |  |
| 102194 | Wormwood | Event | empty |  |  |
| 102195 | Wrath of the Inner Circle | Political Action | empty |  |  |
| 102196 | Writ of Acceptance | Equipment | empty |  |  |
| 102197 | Wrong and Crosswise | Reaction | has-content | modifyIntercept |  |
| 102200 | Year of Fortune | Political Action | has-content | modifyStealth |  |
| 102203 | Zaire River Ferry | Equipment | has-content | modifyStealth |  |
| 102206 | Zillah's Tears | Action | has-content | actionStealth |  |
| 102207 | Zillah's Valley | Master | empty |  |  |
| 102209 | Zip Line | Action | has-content | modifyStealth |  |
| 102211 | Zoning Board | Master | has-content | modifyStealth |  |
| 102212 | Zoo Hunting Ground | Master | has-content |  |  |
| 102235 | Dark Web Procurer | Ally | fixed | actionStealth | fixed (0.12.19) |
| 102236 | The British Museum, London | Master | empty |  |  |
| 102238 | Enhanced Coagulant | Equipment | has-content | prevent |  |
| 102239 | Michael Harris, the Incinerator | Ally | fixed | actionStealth | fixed (0.12.19) |
| 102240 | The Mithraeum, London | Master | empty |  |  |
| 102241 | Mithraic Cultist | Master | has-content | modifyIntercept |  |
| 102242 | Mobile HQ, Operation Antigen | Master | has-content | modifyStealth |  |
| 102243 | Ritual Goblet | Equipment | empty |  |  |
| 102244 | The Shard, London | Master | has-content | modifyStealth |  |
| 102245 | Valerie Diaz, Antigen Commander | Ally | has-content |  |  |
| 102268 | Banu Haqim Justicar | Political Action | has-content |  |  |
| 102269 | Camarilla Conclave | Master | has-content | modifyStealth |  |
| 102271 | Confiscation | Political Action | empty |  |  |
| 102272 | Lasombra Justicar | Political Action | has-content |  |  |
| 102273 | Loup | Action Modifier | has-content | modifyStealth |  |
| 102287 | Biotech Company Hunting Ground | Master | has-content |  |  |
| 102307 | Praxis Seizure: York | Political Action | has-content | refPutInPlay |  |
