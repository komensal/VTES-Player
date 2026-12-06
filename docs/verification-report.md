# Verification report (change `weryfikacja-zasad-i-kart`)

Statuses rest on official sources only: printed card text
(`data/vtes-raw.json`), rulings (`npm run rules:lookup`) and rulebooks.
Items not listed here are **unverified**.

## Wave 1: Aim cards (platform 0.11.95)

| Card | ID | Status |
|---|---|---|
| Target Hand | 101938 | fixed |
| Target Head | 101939 | fixed |
| Target Leg | 101940 | fixed |

Tests: `tests/cards/aim.test.ts`, `tests/cards/aim-scope.test.ts`.
Engine: `src/engine/engine.ts` (`addAimRider`, `fireAimRiders`,
`rangeAimSide`, `applyActionCombatEffects`).

| Finding (all fixed) | Cards | Source |
|---|---|---|
| The +2 damage, an unfired rider and the one-aim limit carried into additional strikes | all aim cards | printed text: "this strike", "one aim each strike" |
| "Cannot press this round" lasted the whole combat | Target Head, Target Vitals (101942) | printed text |
| "This action" effects were lost in a later combat of the same action | Target Hand, Target Leg | printed text |
| No aim could be played after committing a strike card in the Determine Range step | all aim cards | [LSJ 20080409] |
| A canceled aim did not count towards the limit | all aim cards | [ANK 20190104] |
| Non-strike damage with a combatant as source could fire a rider | all aim cards | printed text: "damage from this strike" |

Not yet verified for these cards: [PIB 20121031] (a cost added by another
card is still paid when the aim is canceled), and a dedicated dodge /
combat-ends scenario for [RTR 19960221].

Target Vitals was touched by the shared fixes but its own checkbox (task
3.1939) is still open.

## Wave 2: widened pool restored, red tests (platform 0.11.96)

Owner decision (2026-12-04): restore the vampires outside the V5 sets and
fix the red tests. Pool now: 1765 crypt, 2364 library, 42 precons. Tests:
6366 passed, 4 todo, 0 failed; typecheck, build and 20 simulated games clean.

Cause of the former 414 failures: commit `726242a` re-ran the registry
builder with a config that could not reproduce the committed registry.

| Fix | Source |
|---|---|
| `config/crypt-groups.json` opens groups 1-7 and `ANY`, Laibon included | owner decision |
| 10 tournament decks kept in `config/tournament-decks.json` | previous registry |
| Bespoke overlays keep the printed clan icon (Abyssal Hunter, Ahrimane Protectorate, Akunanse Kholo, Ambrosius, Piper plays) | printed icons, rulebook p. 10 |
| 20 Imbued removed from vampire specs and `supported.json`: they had been "vanilla vampires" | `data/vtes-raw.json` type Imbued |
| Tests for 9 invented Discipline masters (ids 900001-900009) removed | no such card in `data/vtes-raw.json` |
| Library discipline `FLIGHT` stored as `flight`; types `Power`, `Conviction` kept | `data/vtes-raw.json` |
| Title table test includes Akunanse Kholo as a Laibon title | printed text of 100034 |

## Open problems (not fixed)

- **About 590 vampires outside the V5 sets print an ability that does
  nothing**, while flagged `supported`. 643 have an empty `flatCrypt` /
  `cryptPerm` spec and non-bare card text; 628 of those are named nowhere
  else in `src/`; 590 remain after discounting printed traits such as
  Sterile. A text heuristic, not a per-card verification. Probed by hand:
  Akram (200033) and Aimery Methuin (200027) have no matching hook. This
  contradicts the "no partial cards" rule, and
  `tests/cards/no-partial-cards.test.ts` does not catch it.
- 17 Imbued library cards (powers and convictions) are in the pool although
  no Imbued can be in a crypt.
- "Cannot press that round" granted by `pressBarIfDamaged` (Sympathetic
  Agony) uses the combat-long press restriction. Read in code only.

## Crypt: vampires with empty abilities (platform 0.11.97–0.12.03)

About 590 widened vampires printed an ability that did nothing. 298 are
still empty. Each fixed vampire has a scenario test in
`tests/cards/crypt-verify-wave-1.test.ts` … `-7.test.ts`.

| Platform | Vampires fixed | Family |
|---|---|---|
| 0.11.97–0.11.98 | 123 | simple statics |
| 0.11.99 | 35 | statics and combat |
| 0.12.00 | 27 | granted actions |
| 0.12.01 | 49 | phase abilities |
| 0.12.02 | 32 | costs, blocking, torpor, hand size |
| 0.12.03 | 21 | polling, after combat, combat statics |

## Library: cards added in bulk are not implemented

Found in 0.12.03. **The statement that every library card in the pool is
whole is false.** 8 of the bulk cards have been rewritten or verified so far (the 68 requirement-line-only cards not counted):

| Platform | Cards | Family | Engine defects or gaps found |
|---|---|---|---|
| 0.12.04 | 31 | combat | "before range" cards were offered in the wrong window |
| 0.12.05 | 8 | combat | once-only round damage at strike resolution never fired |
| 0.12.06 | 27 | action modifiers and reactions | block-failure cards were plain stealth/intercept; Covincraft had no clan requirement; Council of Seraphim had no burn option |
| 0.12.07 | (68) | printed requirement lines only | 68 cards had no "Requires" line at all, so anybody could play them. Their effects are NOT verified by this. |
| 0.12.08 | 12 | action modifiers and reactions | "the action fails" had no way to be played by a reaction; after-resolution unlocks were offered during the action |
| 0.12.09 | 16 | equipment: weapons and statics | an additional strike granted by a card IN PLAY could never be taken: the grant window opened only for cards in hand; the AK-47 offered its extra strike there to a bearer who had not fired it |
| 0.12.10 | 18 | combat: strikes and strength | **two printed modes at the same level shared one option id and always resolved as the first one — 160 cards**; Cobra Fangs, Fleshcraft, Still the Mortal Flesh and Imposing Phantasm printed riders the engine did not have |
| 0.12.11 | 8 | combat: presses, immunity, random discards, long range | Mighty Grapple pressed (forced) instead of striking; no round-long or bought continue press, no immunity to aggravated damage, no combat that defaults to long range |
| 0.12.12 | 16 | action modifiers and reactions | a card could not be put on the actor to work only against its controller; no "this action diablerizes" mark; a vampire barred from blocking mid-attempt kept blocking |
| 0.12.13 | 17 | equipment: locations, vote sales, granted actions | a card that granted an action did not mark it as requiring the card sect [LSJ 20080604]; nothing gave blood in the master phase, sold votes for blood, or forbade other equipment from raising one bleed; Agate Talisman could not be equipped below capacity 4 |
| 0.12.14 | 18 | weapons and one location | a weapon could not also be a hand strike, guard against melee strikes, grow from soul counters or burn life; a cost could not be halved; a prevention ability could not recharge each round |
| 0.12.15 | 19 | retainers | ten retainers were modelled as cards played from hand (stealth, bleed or intercept modifiers) instead of retainers in play; retainer damage could not be limited to an acting opponent; a blocker penalty could not be limited to bleeds |
| 0.12.16 | 20 | allies | seven allies lacked their printed abilities; "cannot take actions" and "once each combat, an additional strike" did not exist; the printed capacity of an ally that plays cards "as a vampire with a capacity of N" was compiled and read by nothing (Rafastio Ghoul) |
| 0.12.17 | 21 | allies | fourteen allies lacked their printed abilities; damage immunity, reduction and a per-effect cap, strength per life, an infernal ally and "burn life for +bleed" did not exist; "steal from a minion" reached only other Methuselahs' vampires |
| 0.12.18 | 22 | allies | seven allies lacked their printed abilities; lock-for-intercept and lock-for-maneuver on an ally, punishing a failed action and an ally dodge did not exist |
| 0.12.19 | 23 | allies | seven allies lacked their printed abilities; moving or burning a discipline card, refunding burnt equipment, a filtered equip search and paying pool for the range did not exist |
| 0.12.20 | 24 | actions | seven actions did nothing but add stealth: no sweep of the uncontrolled region, no crypt search into it, and [aus][dem] was playable with either Discipline |
| 0.12.21 | 25 | actions that stay on a vampire | attached cards from an action lost the card's own statics and could not remember the acting vampire; Bloodbath and Blood of the Sabbat accepted any title |
| 0.12.22 | 26 | bleed caps, unlocks, locked-actor and table damage actions | an action card could not be played by a locked vampire; damage owed regardless of blocks had no home on action cards |
| 0.12.23 | 27 | masters with statics and table-wide rules | a seat card could not use the phase-action family (it needs a bearer); Dominion had no Black Hand attach filter |
| 0.12.24 | 28 | masters with their own economy (3 of them verified as already correct) | no seat card could unlock a clan or tax one in the unlock phase; Failsafe had no pool-threshold payout |
| 0.12.25 | 29 | masters (Paths, locations, one-shots) | five Path masters compiled as combat prevention; nine more masters empty or wrong; new end-only press from a location, one-shot crypt search |
| 0.12.26 | 30 | masters (locations, auras, one-shots) | Gird Minions and The Eternals of Sirius did not do what they print; new either-credit static, political stealth aura, title stripping |
| 0.12.27 | 31 | masters (seat triggers, Swiss Cut, Sermon of Caine) | six masters were empty or a bare pool gain |
| 0.12.28 | 32 | Horrid Reality, contracts, Shakar, Blessed Resilience | Horrid Reality raised a choice nothing answered; Black Hand requirement ignored on masters; contracts and Shakar empty |
| 0.12.29 | 33 | Masters: seat locks, countdown, crypt searches | searchToHand-style choice dispatcher overwrites earlier choiceOptions; Using the Advantage played as one-shot pool |
| 0.12.30 | 34 | Bamba token vampire; referendum locks, drain, counters, triggers | Bamba's search choice was never answered and it was marked unique; seat masters were empty or wrong one-shots; the dealt-game walker could loop on repeated blocks |
| 0.12.31 | 35 | Table masters: opera, theater, bleed ceiling, hunting ground, derangements | attach could not require a Discipline; seat masters were empty |
| 0.12.32 | 36 | Carnivale, Cairo Airport, Obsession, Lazarene Inquisitor | masters whose abilities were empty or turned into one-shot modifiers |
| 0.12.33 | 36b | Strained Vitae Supply, Lazarene Inquisitor follow-up | the hunt stealth removal reached card hunts [PIB 20120204]; 'up to 2' blood offered only 2 |
| 0.12.34 | 37 | Maleficia, Striga, Drop Point, Tend the Flock, Khobar Towers, watchtowers | Drop Point removed one ash card and never searched; Khobar Towers gave 1 pool for nothing |
| 0.12.35 | 38 | blood hunt answers, masters | Ebony Fox Hunt / Gangrel Conspiracy used a broken cancel path (bespoke blood hunt answers now); Camarilla Conclave was a bare +1 stealth; Dis Pater a free +1 bleed; Secret Horde gained 1 pool; Mistrust, Great Symposium, Marrakesh Codex did nothing |
| 0.12.36 | 39 | masters; reaction-card bar | 'cannot play reaction cards' on a chosen minion was never enforced for hand reactions (engine fix); Illegal Search, Blind Spot, Danse Macabre, Conductor, Admonitions, Brothers Grimm, House of Sorrow, Heidelberg Castle did nothing |
| 0.12.37 | 40 | sect changes, new arrivals | no sect change besides one anarch card (titles now go dormant); Into the Fire, Out of the Frying Pan, Seattle Committee, Galaric's Legacy, New in Town, Paragon did nothing; Legendary Vampire was a bare bleed modifier |
| 0.12.38 | 41 | action-answering masters | Chanjelin Ward missing its fail clause; Secret Passage, Talons, Ravager, Storm Sewers did nothing; Humanitas and Remover were bare stealth modifiers |
| 0.12.39 | 42 | mistrzowie: lokacje i wędrujące karty | 8 pustych mistrzów; nowy hak zyskiwania puli; blok może spalić działającego bez walki (Millicent) |
| 0.12.40 | 43 | mistrzowie: Black Hand, przechwycenie, lokacje | 8 pustych mistrzów; karta przenosząca się na przeciwnika nie może uruchomić się ponownie w tej samej walce; stealth do końca tury |
| 0.12.41 | 44 | mistrzowie: patroni, obozy, głosy | 5 pustych mistrzów; leczenie 2 obrażeń za 1 krew; głosy z karty dla każdego gracza; zagranie out-of-turn jako alternatywny tryb zwykłego mistrza |
| 0.12.42 | 45 | mistrzowie: lokacje za pulę, rany przy odblokowaniu | 5 mistrzów; pula za posiadanie karty także przy walce o unikat; odblokowanie nosiciela jako wyzwalacz; pamięć udanych krwawień |
| 0.12.43 | 46 | political actions | Gangrel Justicar, Praxis Seizure: Venice and 13 other political actions had no effect; chosen-minion referendums could be called with no legal selection (LSJ 20100129); new module referendums.ts. |
| 0.12.44 | 47 | political actions | Four Acceptance cards, Confiscation, The Secret Must Be Kept, Patsy, The Peace of Khetamon, Seraph and Hand Intervention had no effect; Seraph is now a grantable trait; a vampire sent to the uncontrolled region leaves lock and torpor behind. |
| 0.12.45 | 48 | political actions | Hierophant, Political Flux, Overseer, Snipe Hunt, Watchtower: Greatest Fall and Sweeper had no effect; the oust reward and votes ignored in favour are now referendum/state facts. |
| 0.12.46 | 49 | masters | Eight masters had no effect (Curse of Nitocris, Vicissitude Poisoning, Alternate Personality, Tragic Love Affair, Steam Tunnels, Prophecies of Gehenna, Virolax Facility, The Mithraeum); new module masters.ts and hooks for gaining the Edge, a bearer playing a card and a vampire burning. |
| 0.12.47 | 50 | masters | Seven masters had no effect (both Paths, Thicker than Blood, Nosferatu Hosting, Kaymakli Nightmares, Jake Washington, Nod). |
| 0.12.48 | 51 | empty equipment | the rescue discount applies to the whole action [PIB 20110918]; the Sabbat Inquisitor now shows the card it looks at; frenzy immunity from a card in play; ash-heap actions |
| 0.12.49 | 52 | empty weapons | weapons gain alternative strikes, prevention rules, double mending, torpor strikes that hand the weapon over, and a burn-weapon first strike; Concealed Weapon may now bring in a Dagger |
| 0.12.50 | 53 | empty equipment | a card on a burned minion now hears of it (Soul Gem); diablerie leaves behind equipment that forbids being taken |
| 0.12.51 | 54 | empty allies | Caiaphas Smith, Informant, Courier, Deviki Prasanta, Grey Thorne, Escaped Mental Patient and Valerie Diaz had no effect. Engine finding: a weapon declared on an ally was silently ignored (only equipment and crypt compiled it); new hook onBeforeUnlockSweep. |
| 0.12.52 | 55 | empty retainers and allies | Redcap Wilder, Spiritual Protector, Camarilla Vitae Slave, Duma Rafiki and Emerald Legionnaire had no effect (Legionnaire was also marked unique). Engine: per-version cost change, capacity cap on a block toll, Discipline level until a master phase, retainer strike-resolution choice. |
| 0.12.53 | 56 | empty allies | Bima, Infernal Servitor, Nocturn, Puppeteer and Reanimated Corpse had no effect; Infernal Servitor ignored its infernal requirement. Engine: per-version ally disciplines, combat-only and non-ally restrictions on playing as a vampire, repeatable recruit at a growing cost. |
| 0.12.54 | 57 | empty equipment | Elixir of Distillation, Garrote, Gran Madre di Dio, Orb of Ulain, Learjet, Pier 13, Mokolé Blood and Codex of the Damned had no effect. Engine findings: minions returned from the ash heap or library skipped their enter-play hooks; capacity drain with a master-phase restore; store fill from library and ash heap. |
| 0.12.55 | 58 | Events with no effect (Anthelios, NSA Trio, Scourge, Uncoiling, Waiting Game, White Nights, Wormwood) | empty event specs did nothing in play |
| 0.12.56 | 59 | Intercept reactions (Quicken Sight, Read the Winds, Ministry, Tourette's Voice, Speak with Spirits, Eyes of the Beast, Savannah Runner) | reactions all reduced to +1 intercept; mode-level alsoByLockedMinion ignored |
| 0.12.57 | 60 | Failing and voting reactions (Loyalist, Wrong and Crosswise, Hide the Heart, Ignis Fatuus, Scobax, Detect Authority, Mistaken Identity, The Mole) | reactions were all +1 intercept; Loyalist had no clan requirement |
| 0.12.58 | 61 | Blocker reactions (Mental Maze, Bloodstorm of Chorazin, Guardian Vigil, Hard Case, Veil of Silence) | after-block reactions only worked for two effect kinds and only their first mode |
| 0.12.59 | 62 | Cancelling reactions (Iron Heart, Pseudo-Blindness, Ophidian Gaze, Scry the Hearthstone) | reaction cards could not cancel cards at all; the specs gave +1 intercept |
| 0.12.60 | 63 | modyfikatory anulujące reakcje i bloki | Approximation of Loyalty, False Resonance, I am Legion, Crocodile's Tongue, Into Thin Air, Gang Tactics były zredukowane do +stealth; dodano anulowanie reakcji, zakaz bloku dla kontrolera, zamknięty zasięg, kary intercept; Gang Tactics nie wymagało klanu |
| 0.12.61 | 64 | modyfikatory przy ogłoszeniu akcji | Nightshades, Recurring Contemplation, Divine Image, Neutral Guard, Ni Dieu ni Maître, Memory Rift zastępowały całość +1 stealth lub błędnym efektem; dodano kary intercept, zakaz i blokadę wybranego, zasięg na całą akcję, kombinacje Dyscyplin, limit raz na turę |
| 0.12.62 | 65 | modyfikatory zablokowanej akcji | Mirror's Visage, Red Herring, Tangle Atropos' Hand, Psychomachia, Phantom Speaker, Power of One były +stealth/zapobieganie; dodano przerwanie akcji, zwrot karty, stealth na następną akcję, filtry blokującego |
| 0.12.63 | 66 | krwawienie, skradanie i ogłoszenie | Inevitability of the Void, Revelation of Desire, Dirty Little Secrets, Strange Day, Uncontrollable Rage, Squirrel Balance, Inspire Greatness, Under My Skin miały błędne zapisy; Strange Day grało się w oknie bloku zamiast przy ogłoszeniu; naprawiono gubione ridery walki (zakaz manewru) |
| 0.12.64 | 67 | modyfikatory warunkowe | The Guruhi Are the Land, Hag's Wrinkles, Mole's Tunneling, Make an Example, Psalm of the Damned były zredukowane do bleed/stealth; dodano warunki hunt/equip, premię z polowania, filtr blokującego, obrażenia obu stronom |
| 0.12.65 | 68 | dual modifier/reaction cards | polling enumerator ignored a dual card's per-mode role |
| 0.12.66 | 69 | modifier/combat dual cards | the modifier/combat wrapper dropped the combat half's limits and triggers |
| 0.12.67 | 70 | combat cards (strike riders, resolution damage) | combat cards with a scaling blood cost had no model of it |
| 0.12.68 | 71 | Abombwe frenzy cards and their reflex cancel | keyword frenzy cancels never matched frenzy cards |
| 0.12.69 | 72 | Combat cards that restrict or tax the opposing minion | no strike could be taxed or declined; post-damage window opened only for 3+ damage |
| 0.12.70 | 73 | Combat strikes that attach a card or strip one | a weapon strike could not carry a put-this-card-on-the-foe rider; a combat-ends attach copied the card instead of moving it |
| 0.12.71 | 74 | Retainers with combat, intercept and stealth abilities | Hatch the Viper was two single-Discipline cards instead of one needing both |
| 0.12.72 | 75 | Allies (Shambling Hordes, Corrupt Construction, Brigitte Gebauer, Tye Cooper) | recruit had no ash-heap/hand feeding step, no lock-for-bleed ally ability and no life cost on a blocked bleed |
| 0.12.73 | 76 | Allies (Member of the Entourage, Draeven Softfoot, Gianna di Canneto, Tunnel Runner) | no way to ward a Discipline off a minion, burn a blocker before block resolution, spend life for stealth or intercept, or have a stolen life bite back |
| 0.12.74 | 77 | Allies (Veneficti, Guardian Ghoul, Eccentric Billionaire, The Ghouls of Plaza Morería) | no way to replace a location burn, discount by locking an ally, drain counters as another vampire's action, or protect a minion from weak actors |
| 0.12.75 | 78 | Allies (Hexaped, Arcane Appraiser, Ananasi Vampirephile, Samuel Haight) | no way to link a vampire to a Methuselah, burn a rival unique copy, set the next round's range, or turn a granted referendum into a Red List mark |
| 0.12.76 | 79 | Equipment (Reliquary: Trinket, Kduva's Mask, Guarded Rubrics, Tapestry of Blood) | no way for an attached card to radiate a cost only while its bearer acts or is ready, nor to discard or peek-and-burn as a granted action |
| 0.12.77 | 80 | Equipment (Ritual Scalpel, Seal of Veddartha, Ruins of Ceoris, San Lorenzo de El Escorial) | no per-counter Discipline levels, no mortal-harming or uncontrolled-blood-stealing grants; location cards were tagged equipment |
| 0.12.78 | 81 | Equipment (Nightstick, Meat Hook, Starshell Grenade Launcher, Enhanced Coagulant) | no parry strike, no opposing strike against a weapon, no stealth-reducing lock; a weapon destroyed by a first strike still struck |
| 0.12.79 | 82 | Equipment (Vial of Garou Blood, Shackles of Enkidu, San Nicolás de los Servitas, Zaire River Ferry) | no before-range burn for a combat-long extra strike, no shackles, no pool surcharge for actions aimed at a minion, no uncontestable location (its rival check skipped non-equipment locations) |
| 0.12.80 | 83 | Cards put on any minion (Bloodstone, Ilomba, Swarm) and Canopic Jar | no way to equip or employ onto another minion; no retainer whose bearer pays its lives; equipment printed in [dis]/[DIS] offered only its first version |
| 0.12.81 | 84 | Equipment (ring, writ, goggles, coach) | Martinelli's Ring, Writ of Acceptance and Light Intensifying Goggles did nothing and Polaris Coach only gave free stealth; built the temporary sect override, the ward against [dem]/[ser]/Malkavian cards, the aim-card store and the coach's blood fuel and block restriction |
| 0.12.82 | 85 | Equipment (RV, Kaymakli, Reliquary) | Highway Haven: RV, Kaymakli Fragment and Reliquary: Akunanse Remains were replaced by unrelated generic effects (free stealth or bleed); Talbot's Chainsaw and The Book of Going Forth by Night checked and kept |
| 0.12.83 | 86 | Retainers (Charigger, Charnas, Messenger) | Charigger, Charnas the Imp and Ghoul Messenger only granted free stealth or bleed; built the burn replacement with soul counters, the imp's bite and move, and the messenger action |
| 0.12.84 | 87 | Allies (Ohoyo, Ossian, Vivienne) | Ohoyo Hopoksia and Vivienne Geroux were vanilla bodies and Ossian had unrelated stealth and maneuver effects; built the combat takeover, the Auspex silence and healing feed, and control passing |
| 0.12.85 | 88 | karty bojowe: odłożone na walczącym, rzut monetą | The Black Beast, Gemini's Mirror, Disguised Weapon, Darkness Within i Eye of Unforgiving Heaven robiły coś zupełnie innego niż drukują |
| 0.12.86 | 89 | karty bojowe: koniec rundy i krok press | Olid Loa, Pulled Fangs, Revelation of Wrath, Roll i Save Face miały zaślepki; dodane: utrata zdolności retainerów, torpor zamiast polowania, licznik obrażeń od przeciwnika, zwrot karty z popiołów |
| 0.12.87 | 90 | karty bojowe: zamiast spalenia, broń, pułapka, znak | Reform Body, Strike at the True Flesh, Trap, Tortured Confession i Tracker's Mark miały zaślepki; Reform Body dzieli teraz okno 'zostałby spalony' z Abandoning the Flesh i jest pytane przed diablerie |
| 0.12.88 | 91 | karty bojowe: Mummify, infekcja, ponowny cios, anulowanie szału | Mummify, Creeping Infection, Primal Instincts, Tranquility, Orgy of Blood i Kraken's Kiss miały zaślepki; naprawiony wyjątek silnika, gdy kartę grano na końcu rundy po spaleniu przeciwnego sojusznika |
| 0.12.89 | 92 | Heaven's Gate, Shotgun Ritual, Target Retainer, Fata Amria (walka) | ally ginący od obrażeń omijał wszelkie reakcje 'zostałby spalony'; dodano typ karty walka/reakcja |
| 0.12.90 | 93 | Evil Eye, Supernatural Resistance (anulowanie przy zagraniu) | karta akcji nigdy nie mogła zostać anulowana przy zagraniu (brak ramki akcji) |
| 0.12.91 | 94 | Spiritual Guidance, Reality Mirror, Infernal Pursuit (karty z popiołów) | brak uwag silnikowych |
| 0.12.92 | 95 | Predator's Communion/Mastery, Unseen Hibernation, Taking the Skin: Vulture | efekt 'ten wampir się odblokowuje' na reakcjach i modyfikatorach był po cichu ignorowany |
| 0.12.93 | 96 | Bind the Night-Walker, Shattered Mirror, Veiled Sight (reakcje blokujące) | brak 'zakończ akcję' bez otwartej próby bloku |
| 0.12.94 | 97 | Repulsion, Sleep Unseen, Glare of Lies (modyfikatory i reakcje) | brak manewru tylko-na-daleki dystans |
| 0.12.95 | 98 | 11 politycznych atrap (Dogs of War, Fanfare, Kuta, NGS, Trumped-Up Charges i in.); Justicary, Praxis Seizure i Crusade zweryfikowane | wielomodowe akcje polityczne oferowaly tylko pierwszy tryb i nie przekazywaly go do referendum; brak glosow staych w referendum |
| 0.12.96 | 99 | 13 pustych akcji politycznych (Reinforcements, Sabbat Threat, My Kin, Vilification, Free States Rant, Veles' Hunt, miejsca przy stole i in.) | karty zmieniajace uklad stolu i kierunek tur; warunki skladane po jednym |
| 0.12.97 | 100 | ostatnie 6 pustych akcji politycznych (Anathema, Imperator, Blood Siege, Praxis Solomon, First Tradition, Brinksmanship) | brak mechanik: pomijanie tury, wymuszone wycofanie, ustepowanie w spornych kartach, tytul Imperatora |
| 0.12.98 | 101 | Red List and the 13 Trophies | The printed Red List trait was never read off crypt cards; marking and the +1 stealth combat action did not exist; burning a Red List minion in combat gave no Trophy; Trophies attached directly on play instead of waiting uncommitted; ten Trophies did nothing or the wrong thing |
| 0.12.99 | 102 | Attached and table masters | Ten empty masters; no out-of-turn master could be played in the influence phase; Treaty, superior-as-though and discipline-mirroring did not exist |
| 0.13.14 | 122-124 | Mundane, 6 Gehenna events (Unmasking, Fall of the Sabbat, Fourth Cycle, Nightmares upon Nightmares, Veil of Darkness, Rise of the Nephtali), The Crusader Sword | Mundane's cancel half and attach/tax were empty; Gehenna events were permanent shells (no effect); card maneuvers and weapon maneuvers ignored every 'cannot maneuver' static (Mowgli, Ysador) - fixed with canManeuverNow; new Liaison title with younger-yields contest; replacement held until the master phase; Veil reveals before the replacement draw |
| 0.13.12 | 119-121 | Mastery: Watchtower Wolves Feed, Mobile HQ Operation Antigen, Redline | All three were shells. New: aura stealth + blackHand filter, requiresGehennaInPlay, rushGrant target.sect, pressPerCombatAgainstSect, burnOnSectChange; Michael Harris and Valerie Diaz lacked the antigen tag. Deviation: Wolves Feed upkeep lets the pool go to 0; Redline press-vs-Camarilla only asserted as static. |
| 0.13.11 | 115-118 | Mastery: In Memory of the Two Lands, The Shard London, Filchware's Pawn Shop, Haqim's Law Judgment/Leadership | All five were shells. New: playCardFromHand can equip from any ash heap, poolForOldestOfClan primitive, rushGrant who.sects union. Deviation: Filchware picks the card at resolution, not announcement; In Memory strength only in combat window. |
| 0.13.10 | 113-114 | Mastery: Research/Development/Mithraic Cultist + verify Achilles Heel, Tajdid, Legacy of Caine, Cavalier | Development was an empty effect and Research's area was read by nothing: added seat.replacingCard + canRedirectDraw so the research area replaces a Development draw. Mithraic Cultist was a shell: now attaches, +1 vote while controlling Mithras, +1 intercept vs Mithras/members/cards, one per vampire. |
| 0.13.09 | 112 | Mastery: Guide and Mentor | Guide and Mentor was a shell (putInPlayMaster did nothing, no action); now a seat permanent with a +1 stealth fetch action: archetype from library, X pool, 1 blood, one archetype per vampire. |
| 0.13.08 | 111 | Bounty, Static Virtue | Bounty and Static Virtue were effect-less shells (Bounty's counters, torpor/burn/diablerie payouts and burn-when-empty were all no-ops). Both rebuilt as overlays with tests. Deviation: Bounty's burn-in-combat payout goes to the opposing minion's controller from onBearerBurned (outside combat nothing is paid). Found: Cadet and Brainwash need attachment to a minion in the UNCONTROLLED region, which the engine cannot model (getMinion/findMinion/allEntries ignore uncontrolled cards); deferred with the Powerbase trio and Zoning Board. |
| 0.13.07 | 110 | Sunset Strip, Hollywood | Sunset Strip was a bare +1 stealth modifier. Now two locks: +1 stealth on every hunt (an aura set on use, dropped as its controller unlocks) and a 1 blood-or-pool discount on recruiting a mortal ally / employing a mortal retainer. The discount's 'never below 0' rests on the shared cost clamp. |
| 0.13.06 | 109 | Tremere Convocation | Tremere Convocation was a bare +1 stealth modifier. Now: requires a controlled Tremere, an aura giving every Tremere +1 stealth on actions requiring Blood Sorcery, basic Blood Sorcery plays superior combat modes (engine mark kept by syncTreaty), and any minion may burn it as a Ⓓ action with Malkavians at -1 stealth. Malkavian stealth clause rests on the shared vulnerableTo machinery; only the burn option's existence is asserted. |
| 0.13.05 | 108 | Laibon masters (Aye, Orun, Pallid) and Goblinism | Aye, Orun and Pallid were empty shells: no frenzy cancel, wake, burn-on-burning, overflow burn, +2 capacity vs other Methuselahs, Orun burns, Pallid attach rules or alternate +1 intercept. Goblinism (a spec that burned nothing and searched equipment into play) now burns a location at [pot] and searches a location into hand at [myt]/[MYT] (haven placement). Engine: capacityOf reads orunBoost; burn attribution (noteBurnBy); withOrunView; burnWhenOverCapacity/burnIfBearerHas. Deviations: Orun/Aye burn one at a time, the Methuselah does not choose which; Orun's non-mortal-target burn is skipped if the target was destroyed by the action itself. |
| 0.13.04 | 107 | Master: Path of Evil Revelations, Path of the Void, The Path of Tears (+ poprawki Lilith / Death and the Soul) | Trzy karty Path były puste. Poprawki istniejących: The Path of Lilith palił pulę w fazie odblokowania posiadacza zliczonego wampira zamiast w fazie kontrolera Ścieżki (każdy Methuselah z torturowanym wampirem); Death and the Soul oferowała Discipline master wampirowi bez sprawdzenia reguł przyczepiania. Silnik: MinionState.scarcePaid. Uwaga: klasyfikator kart nie widział masters.ts; The Path of Service wymaga cechy slave w krypcie (odłożone). |
| 0.13.03 | 106 | Master: Frenzy, Battle Frenzy, Brujah Frenzy, Rötschreck | Cztery karty frenzy były puste (nigdy nie oferowane). Silnik: rundowe zakazy sprzętu i zakończenia prasą, automatyczna prasa Frenzy, darmowy dodatkowy cios i spalanie krwi Battle Frenzy, Meditative Grove dla masterów. Błąd: Improvised Tactics [aus] dobierał tylko w 1. rundzie (pressStepDrawDone nigdy nie zerowane); [pot]/[pro] tej karty nadal niepełne. |
| 0.13.02 | 105 | Left for Dead, Retribution, Guinea-Bissau Carnival | Left for Dead (zastępuje Heaven's Gate w oknie spalenia sojusznika), Retribution (rejestr krwawień bledBy) i Guinea-Bissau Carnival (aura perAttached) miały atrapy specyfikacji |
| 0.13.01 | 104 | mistrzowie poza turą i sieciowe (7) | Diamond Thunderbolt, Madness Network, Malkavian Prank, Political Seizure, Powerbase: Tshwane, Regarhagan's Hold i Subdued by the Blood były puste; silnik: karty z ręki odpowiadają na zmianę kontroli, początek walki, diablerię i fazę odblokowania rywala; spór o dwie różne karty (Political Seizure); Malkawianie działają w cudzej fazie sług |
| 0.13.00 | 103 | mistrzowie stołowi i Choir (11) | Betrayer, Blessing of the Beast, Choir, Cracking the Wall, Hanging Fermata, Last Stand, Leadership Vacuum, Malkavian Game, Père Lachaise, Research i Ruins of Charizel nic nie robiły; silnik: następna tura może przejść do innego gracza, pogrzebany wampir wraca do gry, mistrz poza turą reaguje na upadek tytułowanego wampira |

Tests: `tests/cards/library-verify-wave-10.test.ts`,
`tests/cards/library-requirement-lines.test.ts`.

Requirement lines still not expressible: Auto-da-fé (Inquisitor), the
Blood Brother circle cards, Chiram's Hold, Circle, Collapse the Arches
(both handled by usability rules), Excellent Thirst (no blood), Expiate
(imbued), Knotted Cord (infernal), Leech (mortal, ghoul or mage).

Commit `450f606` added 1389 library specs. 246 have no
effect at all. In the samples of the rest, most specs did not match the
printed text (for example Sanguine Entrapment made its player dodge and
end combat instead of barring the opponent; fixed in 0.12.03). The full
list is `docs/library-bulk-audit.md`. These cards are still admitted in
`config/supported.json`; whether to withdraw them until fixed is open for
the owner.
