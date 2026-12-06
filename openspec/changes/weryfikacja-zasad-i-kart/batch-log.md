# Batch log

One line per batch: date | version | section | items ticked | fixes | hard-cases added

2026-12-06 15:14 | v0.13.15 | 3 | 1 (3.810 Garrote, finished leftover) | Garrote close-range-only strike (onlyAtCloseRange) | 0
2026-12-06 15:21 | v0.13.16 | 3 | 6 (.44 Magnum, Razor, AK-47, Assault Rifle, Baseball Bat, Bastard Sword) | none needed (tests only, wave-125; Bat rulings on Gift of Bellona/Freak Drive not exercisable, cards not in pool) | 0
2026-12-06 15:28 | v0.13.17 | 3 | 4 (Blow Torch, Brass Knuckles, Chainsaw, Combat Shotgun) | none needed (tests only, wave-126) | 1 (Blade of Bellona: no equip-from-minion action)
2026-12-06 15:38 | v0.13.18 | 3 | 7 (Deer Rifle, Desert Eagle, Flamethrower, GP Chainsaw, Grenade, Hawg, Mark V) | none needed (tests only, wave-127) | 0
2026-12-06 15:45 | v0.13.19 | 3 | 7 (Meat Cleaver, RPG Launcher, SNS, Sawed-Off, Sengir Dagger, Smoke Grenade, SMG) | none needed (tests only, wave-128) | 1 (Sniper Rifle)
2026-12-06 15:52 | v0.13.20 | 3 | 4 (Helicopter, Sport Bike, Stolen Police Cruiser, Unlicensed Taxicab) | none needed (tests only, wave-129; Taxicab now tested on real statics) | 0 (Ambulance, Delivery Truck left for a later vehicle batch)
2026-12-06 16:01 | v0.13.21 | 3 | 4 (Ivory Bow, Righteous Blade, WP Grenade, Waxen Poetica) | none needed (tests only, wave-130) | 4 (Living Wood Staff, Kali's Fang, Talbot's Chainsaw, Sword of the Archangel)
2026-12-06 16:09 | v0.13.22 | 3 | 4 (IR Goggles, Laptop Computer, Leather Jacket, Powder of Rigidity) | Kevlar Vest: one-per-minion exclusiveKey was missing | 2 (Kevlar Vest rulings, Monocle of Clarity empty)
2026-12-06 16:45 | v0.13.23 | 3 (decided hard case) | 1 (3.175 Blade of Bellona) | built basic equip-from-another-minion action (docs/equip-from-minion-design.md, tests/cards/equip-from-minion.test.ts) | 0
2026-12-06 16:58 | v0.13.24 | 3 (decided hard case) | 1 (3.1816 Sniper Rifle) | snipe only if equipped when blocking (CombatFrame.equippedAtBlock, wave-132) | 1 (Lucian missing clauses)
2026-12-06 17:02 | v0.13.25 | 3 (decided hard case) | 1 (3.1032 Kali's Fang) | none needed (tests only, wave-133) | 0
2026-12-06 17:08 | v0.13.26 | 3 (decided hard case) | 1 (3.1931 Talbot's Chainsaw) | equipment-provided action fizzles when detached (ActionFrame.equipmentSource, RTR 19960221; wave-134) | 1 (Mictlantecuhtli weapon immunity)
2026-12-06 17:20 | v0.13.27 | 3 (decided hard case) | 1 (3.2258 Sword of the Archangel) | none needed (tests only, wave-135; stale comment fixed) | 0
2026-12-06 17:30 | v0.13.28 | 3 (decided hard case) | 1 (3.1040 Kevlar Vest) | gun-strike prevention pool spread over strikes, carries over, min(points,damage) (CombatFrame.gunPreventionLeft; wave-136) | 0
2026-12-06 17:40 | v0.13.29 | 3 (equipment) | 4 (Amulet of Temporal Perception, Blood Tears of Kephran, Bowl of Convergence, Cloak of the Abalone) | none needed (tests only, wave-137 + legacy-equipment) | 0 (Ambulance, Delivery Truck queued as decided; Body Bag left for next equipment batch)
2026-12-06 17:45 | v0.13.30 | 3 (decided hard case) | 0 (Ambulance partly done, not ticked) | Ambulance burn action now locks the Ambulance (wave-138 in ambulance.test.ts) | 0 (Ambulance's 2 remaining rulings re-queued)
2026-12-06 17:50 | v0.13.31 | 3 (decided hard case) | 1 (3.45 Ambulance) | none needed (tests only: reaction survives continue, G00105 burn ordering) | 0
2026-12-06 17:55 | v0.13.32 | 3 (decided hard case) | 1 (3.520 Delivery Truck) | none needed (tests only, wave-139) | 0
2026-12-06 18:05 | v0.13.33 | 3 (equipment) | 2 (Codex of the Edenic Groundskeepers, Changeling Skin Mask) | equipment maneuver barred by Drawing Out the Beast (CombatFrame.equipmentManeuvers); equipment-provided bleed fizzles when detached (RTR 19960221); wave-140 | 1 waiting (Eye of Hazimel unpreventable) + 1 decided (Drum discipline half); Body Bag, Book of Going Forth untouched
2026-12-06 17:56 | v0.13.34 | 3 (decided hard case) | 1 (3.591 Drum of Xipe Totec) | equipment-granted disciplines unusable while equipment is barred (MinionState.barredEquipment synced from the combat; docs/equipment-barred-disciplines-design.md; wave-140) | 0
2026-12-06 18:19 | v0.13.35 | 3 (equipment; finished from a dirty tree) | 2 (Femur of Toomler, Heart of Nizchetus) | Flaming Candle: a copy attached to a minion bars another; cards stored on a holder that leaves play go to the ash heap [LSJ 20021128]; wave-141 | 0 waiting; 3 decided queued (Jar of Skin Eaters, Inscription, Candle/Shilmulo rulings)
2026-12-06 18:34 | v0.13.36 | 3 (decided hard case) | 0 (Jar of Skin Eaters partly done, not ticked) | built Jar strike (requiresBloodOnCard), Ⓓ damage action (grant flags aggravated/burnSelfAfter), clan requirement; wave-142; docs/jar-of-skin-eaters-design.md | 0 new (Jar's Gargoyle clause re-queued as decided: slave data + non-bearer actor)
2026-12-06 18:40 | v0.13.37 | 3 (decided hard case) | 1 (3.1020 Jar of Skin Eaters) | slave table (slaves.ts) + slaveBloodGrant: slave Gargoyle moves 1 blood to the Jar (wave-143) | 0
2026-12-06 18:50 | v0.13.38 | 3 (decided hard case) | 1 (3.989 Inscription) | built Inscription: hand fill paying the card's cost (store.fillOnEntry.paysCost), burn-to-use at the holder's level via withInscriptionUse + params.free (docs/inscription-design.md; wave-144) | 0
2026-12-06 19:02 | v0.13.39 | 3 (decided hard case) | 1 (3.1767 Shilmulo Tarot) | none needed (tests only, wave-145: rival copy takes 2 cards then contests, no store limit, Candle LSJ 20060209) | 1 waiting (Candle RTR 20020501)
2026-12-06 19:11 | v0.13.40 | 3 (hunting grounds A–I) | 8 (3.15, 3.49, 3.108, 3.136, 3.288, 3.426, 3.724, 3.996) | none needed (tests only, wave-146: clan gate, unique, own unlock, torpor/full/locked, per-vampire limit) | 0
2026-12-06 19:17 | v0.13.41 | 3 (combat cards A) | 5 (3.13, 3.20, 3.21, 3.43, 3.47) | none needed (tests only, wave-147: Amaranth actor negatives); Alpha Glint 3.40 left unticked (end-of-combat ruling RTR 20001020 not asserted) | 0
2026-12-06 19:31 | v0.13.42 | 3 (combat cards B) | 2 (3.27 Ahriman's Demesne, 3.66 Anesthetic Touch) | Anesthetic Touch spec rewritten: aus=dodge only, obe=hand strike+combat ends, OBE first strike, close range only (wave-148); left unticked: Abandoning the Flesh (torpor clause/per-seat untested), Aid from Bats (Hidden Lurker ruling), Alpha Glint (RTR 20001020) | 0
