/**
 * Card handlers — how cards plug into windows (design §6). The engine
 * never special-cases a card: it asks every registered handler for legal
 * options at the current window, and runs the handler's resolve() when
 * the card's as-played window closes uncanceled.
 */

import type { CombatRole, FreeTextPrompt, WindowId, LegalOption, PlayEffect } from "./options.ts";
import type {
  ActionFrame,
  ActionId,
  ActionKind,
  AfterCombatRider,
  PendingDamage,
  AimRider,
  AmmoLoad,
  BlockAttemptFrame,
  CardInstance,
  CardInstanceId,
  CardPlayFrame,
  ChoiceFrame,
  CombatFrame,
  CombatRoundDamageRider,
  DisciplineLevel,
  GameEvent,
  GameState,
  MinionId,
  MinionState,
  PermanentAura,
  VampireTitle,
  PermanentCostSource,
  PermanentCounterSink,
  PermanentInPlay,
  PermanentStatics,
  PlayCostCardType,
  DelayedDrawCondition,
  PlayCostMod,
  ReferendumAfterEffect,
  ReferendumFrame,
  RushRiders,
  Sect,
  SeatId,
  StrikeKind,
  GrantedStrike,
  Strike,
  VoteGrants,
} from "./state.ts";

/** Whose granted votes these are: a vampire's (cast with its group), or a
 *  Methuselah's from one card (a source of its own). docs/vampire-votes-design.md §4.1 */
export type VoteGrantTo = { minion: MinionId } | { seat: SeatId; card: CardInstanceId; name: string };

/** What a handler may see when enumerating options. Pure — no mutation. */
export interface PlayContext {
  state: GameState;
  seat: SeatId;
  window: WindowId;
  /** Minions an opposing DECLARED strike is attempting to inflict aggravated
   *  damage on, between declaration and resolution (Rötschreck). Filled for
   *  plays from hand only. docs/declared-strike-window-design.md §2 */
  aggravatedStrikeVictims?: readonly MinionId[];
  /** Whose game turn it is. `turn.unlock` is offered to other seats too
   *  ("during ANY Methuselah's unlock phase", Homunculus), so a card that
   *  says "during YOUR unlock phase" must compare this to its controller,
   *  not just `seat`. */
  turnSeat: SeatId;
  /** Innermost action frame, if an action is underway. */
  action: ActionFrame | null;
  /** The unresolved block attempt (action state B), if any — while it
   *  exists the target cannot be changed and the stealth/intercept
   *  "only when needed" rules apply (§3.3). */
  blockAttempt: BlockAttemptFrame | null;
  /** Convenience: blockAttempt !== null. */
  inBlockAttempt: boolean;
  /** The current combat, if any — combat cards check their combatant and
   *  the current step through this. */
  combat: CombatFrame | null;
  /** The card currently in its as-played window, if that is where we are —
   *  cancel-as-played effects target this. */
  pendingCard: CardPlayFrame | null;
  /** The damage packet being resolved in `combat.damageResolution`, if any
   *  (retainer-targeting packets filter prevention modes). */
  pendingDamage?: PendingDamage | null;
  /** The referendum underway, if the current window is a referendum step
   *  (polling-step vote cards read the caller/calling minion here). */
  referendum: ReferendumFrame | null;
  /** Every registered handler, for a card that must reason about a
   *  DIFFERENT card — "equip this vampire with a melee weapon from your
   *  hand" has to know each hand card's type, tags, modes and cost, and
   *  the hand holds only `{ id, name }`. Denormalization answers what a
   *  card knows about itself; this is the one question it cannot.
   *  docs/play-from-hand-design.md §7 */
  registry: HandlerRegistry;
}

/** What a handler may do when resolving. emit() is the only mutation
 *  channel — the engine applies each event to entities and frames. */
export interface EngineOps {
  readonly state: GameState;
  /** Every registered handler — for a card that must reason about a
   *  DIFFERENT card while RESOLVING (the enumeration-time counterpart is
   *  `PlayContext.registry`). A search reads the type and cost of cards
   *  it finds in the library. docs/library-search-design.md §4 */
  readonly registry: HandlerRegistry;
  /** Innermost action frame, if any. */
  action(): ActionFrame | null;
  emit(ev: GameEvent): void;
  /** Queue Tension's "after a ready minion…" drain at the settle boundary;
   *  simultaneous records are ordered by the acting Methuselah
   *  [LSJ 20090208-2]. docs/pool-drain-design.md §11 */
  queueLeaveReadyDrain(args: {
    cardId: CardInstanceId;
    cardName: string;
    minion: MinionId;
    controller: SeatId;
    amount: number;
  }): void;
  /** Action cards call this from resolve(): lock the minion, announce the
   *  action, push the ActionFrame. The engine owns the mechanics; the
   *  handler owns the card-specific parameters. */
  announceCardAction(play: CardPlayFrame, params: CardActionParams): void;
  // Combat-card operations (all called from resolve(); the engine owns
  // the frame mechanics):
  /** Set the playing minion's strike for this round. */
  chooseCardStrike(play: CardPlayFrame, strike: CardStrikeParams): void;
  /** Gemini's Mirror superior. */
  startCoinMirror(play: CardPlayFrame): void;
  /** Blood of the Cobra [QUI]: the next strike this side declares must be
   *  a non-ranged Quietus strike card, used as if ranged. */
  armStrikeAsRanged(play: CardPlayFrame): void;
  /** Olid Loa. */
  silenceFoeRetainers(play: CardPlayFrame): void;
  /** Revelation of Wrath: the damage the foe inflicted on this minion. */
  corruptFoe(play: CardPlayFrame, heavyBonus: boolean): void;
  /** "Put this card on this vampire" (a skin). */
  attachSkin(minion: MinionId, cardId: CardInstanceId, cardName: string, seat: SeatId, statics: PermanentStatics): void;
  /** Predator's Mastery. */
  barWeakBlockers(capacity: number): void;
  /** Stone Travel: the actor may cancel the combat if this action is blocked. */
  offerCancelBlockCombat(seat: SeatId, cardName: string, cardId: CardInstanceId): void;
  /** Spiritual Guidance, Reality Mirror. */
  openAshPlay(play: CardPlayFrame, source: "own" | "foe", anyDiscipline: boolean): void;
  /** Infernal Pursuit. */
  startInfernalPursuit(play: CardPlayFrame): void;
  /** Evil Eye: the opposing minion gets no strike instead. */
  denyStrikeThisRound(minion: MinionId): void;
  /** Shotgun Ritual. */
  openFirstRoundSorcery(play: CardPlayFrame, press: boolean): void;
  /** Target Retainer. */
  aimAtRetainer(play: CardPlayFrame, retainer: CardInstanceId): void;
  /** Heaven's Gate [obe]. */
  gateAlly(play: CardPlayFrame, ally: MinionId, life: number): void;
  /** Heaven's Gate [nec]. */
  preventForAlly(amount: number): void;
  /** Primal Instincts superior. */
  rechooseStrike(play: CardPlayFrame): void;
  /** Kraken's Kiss. */
  krakenKiss(play: CardPlayFrame, superior: boolean): void;
  /** Mummify. */
  mummify(play: CardPlayFrame, mayLeave: boolean): void;
  /** Orgy of Blood. */
  orgyOfBlood(play: CardPlayFrame): void;
  /** Tranquility superior: asked before the cancel. */
  endPressForFrenzyTarget(): void;
  /** Creeping Infection. */
  barBlockerThisAction(minion: MinionId): void;
  /** Strike at the True Flesh. */
  sharpenWeapon(play: CardPlayFrame, damage: number): void;
  /** Baal's Bloody Talons: this round the chosen melee weapon's strikes are
   *  aggravated (+`bonus` each); burned at the end of the round. */
  armWeaponTalons(play: CardPlayFrame, bonus: number): void;
  /** Basilisk's Touch [myt]: if this vampire's hand strikes inflict damage
   *  this round, the opposing vampire goes to torpor / ally burns (and at
   *  [MYT] the vampire burns `burnBlood`). */
  armTorporOrBurnOnHandDamage(play: CardPlayFrame, burnBlood: number): void;
  /** Blood of Acid: this round, damage the opposing minion's strikes inflict
   *  on this vampire is reflected as environmental damage. */
  armReflectDamage(play: CardPlayFrame, aggravated: boolean): void;
  /** Bestial Vengeance: each round of this combat the opposing minion takes
   *  `damage` environmental damage at strike resolution while `retainer`
   *  is still on this vampire. */
  armRetainerEnvironmentalDamage(play: CardPlayFrame, retainer: CardInstanceId, damage: number): void;
  /** Aura Reading: the opposing minion's controller plays with an open hand
   *  for the rest of this combat. */
  openOpposingHand(play: CardPlayFrame): void;
  /** Ashes to Ashes [thn]: this vampire unlocks (if asked), goes to torpor
   *  and gains `gainBlood` from the bank. */
  selfTorporEndingCombat(play: CardPlayFrame, unlockSelf: boolean, gainBlood: number): void;
  /** Trap. */
  layTrap(counters: number): void;
  /** Reform Body: torpor instead of burning. */
  reformInsteadOfBurn(play: CardPlayFrame, blood: number): void;
  /** Save Face. */
  saveFace(play: CardPlayFrame, minion: MinionId): void;
  /** Roll: offer the card back in place of its replacement. */
  queueSelfRedraw(play: CardPlayFrame, name: string): void;
  /** The held replacement draw, taken after all. */
  drawReplacement(seat: SeatId): void;
  /** Declare a strike from a minion's inherent ability (not a played card). */
  chooseAbilityDamageStrike(minion: MinionId, name: string, damage: number, ranged: boolean, aggravated: boolean): void;
  /** Declare a defensive dodge strike from an in-play ally (Carlton Van Wyk). */
  chooseAbilityDodgeStrike(minion: MinionId, name: string): void;
  /** Toggle range; the opponent gets the next maneuver opportunity. */
  applyManeuver(play: CardPlayFrame): void;
  /** Use a press: continue combat, or cancel a standing press to
   *  continue (playing a press card IS the press). */
  applyPressCard(play: CardPlayFrame, toContinue: boolean): void;
  /** Register "this minion burns N before action resolution unless they
   *  block" (Forced Awakening). */
  registerNotBlockPenalty(play: CardPlayFrame, amount: number): void;
  /** The seat-charged variant: "if that minion does not block, burn N
   *  POOL after action resolution" (WMRH Talk Radio).
   *  docs/action-time-locations-design.md §3 */
  registerNotBlockPoolPenalty(minion: MinionId, amount: number, seat: SeatId): void;
  /** "After action resolution, if that action was successful, unlock the
   *  acting minion" (Warsaw Station). */
  /** With `clan`, the unlock waits for the referendum (if any) too. */
  registerUnlockOnSuccess(minion: MinionId, clan?: string): void;
  /** Announce an action granted by a card in play (rush design §2.5,
   *  generalized in docs/granted-actions-design.md §4.1): the engine locks
   *  the minion, records the per-minion per-copy use (p. 20), applies the
   *  action's inherent stealth, and pushes the ActionFrame. Directedness
   *  derives from the target minion's controller; an action with no target
   *  minion is undirected (p. 25). */
  announceEntryAction(
    entry: PermanentInPlay,
    minion: MinionId,
    args: {
      /** Omit for a rush (combat is the effect); set for anything else,
       *  dispatched back to the card's `resolveGrantedAction` on success. */
      effect?: { key: string; params?: Record<string, string> };
      /** "This vampire can BLEED as a Ⓓ action" (Codex of the Edenic
       *  Groundskeepers). Defaults to `cardEffect`, which every granted
       *  action was before; a granted bleed follows all bleed rules
       *  (p. 23). docs/granted-bleed-design.md */
      actionKind?: ActionKind;
      targetMinion?: MinionId | null;
      /** A locked-only rush re-reads this at resolution (G00078). */
      requiresLockedTarget?: boolean;
      /** A Methuselah the action is aimed at ("steal the Edge"). */
      targetSeat?: SeatId;
      /** Every Methuselah targeted by a multi-target granted action. */
      targetSeats?: SeatId[];
      /** A card in play this action targets ("burn this card as a Ⓓ
       *  action") — directed at that card's controller. */
      targetPermanent?: CardInstanceId | null;
      /** Every card in play targeted by a multi-card granted action. */
      targetPermanents?: CardInstanceId[];
      /** The action's own stealth bonus ("as a +1 stealth action"). */
      stealth?: number;
      /** "…as a Ⓓ action that costs 2 pool / 1 blood" — paid at
       *  resolution, only on success (p. 27). */
      cost?: { pool?: number; blood?: number; burnEdge?: boolean };
      riders?: { maneuver?: number; press?: number };
      /** "…as a +1 stealth POLITICAL action" (Anarch Revolt, War of Ages):
       *  one per vampire per turn (p. 24), and undirected — such a grant
       *  passes no `targetPermanent` even though it aims at a card in
       *  play. docs/pool-drain-design.md §6 */
      political?: boolean;
      /** A granted action that is an equip action (Vast Wealth),
       *  [TOM 19960130] [RTR 19960124]. */
      equipAction?: boolean;
      /** The card whose referendum a successful political action calls. */
      referendumSource?: {
        cardName: string;
        cardInstanceId: CardInstanceId;
        fromCardInPlay?: boolean;
      };
      /** The clans the grant's sentence lists as who may act: the action
       *  counts as requiring them [LSJ 20080604]. Spec grants derive it
       *  with `grantRequirement`; bespoke grants pass it by hand.
       *  docs/granted-action-requirements-design.md §3 */
      requires?: { clans: string[] };
      /** "May BURN this equipment and enter combat": spent on success. */
      burnOnSuccess?: CardInstanceId;
      /** "If the action is blocked, cancel combat, burn this card, and do not
       *  lock the blocking minion." */
      burnIfBlockedNoCombat?: CardInstanceId;
    },
  ): void;
  /** Ability-based prevention (War Ghoul's "prevent 1 each round"):
   *  prevents on the current pending damage and marks the card's
   *  per-round use in the combat frame. */
  /** Add Twisting the Knife's extra damage as its own preventable packet,
   *  immediately after the qualifying strike packet resolved. */
  addTwistingKnifeDamage(play: CardPlayFrame, amount: number): void;
  /** Frenzy (master), used on `minion` this round: no equipment, no
   *  presses to end combat, and an automatic press to continue. */
  frenzyMaster(minion: MinionId): void;
  /** Battle Frenzy, used on `minion`: a free additional strike every
   *  round, and 1 blood burned in every press step. */
  battleFrenzy(minion: MinionId): void;
  /** Keep a vampire in combat instead of sending them to torpor now. */
  deferTorporUntilCombatEnds(play: CardPlayFrame, threeCardlessRounds?: boolean): void;
  preventDamageAbility(
    minion: MinionId,
    cardId: CardInstanceId,
    amount: number,
    scope?: "round" | "combat",
    /** Points of a combat-long pool still unspent after this use (Kevlar
     *  Vest). >0 keeps the card out of `usedThisCombat` and records them
     *  in `gunPreventionLeft`; the event then carries what was ACTUALLY
     *  prevented (min of the points and the damage). */
    poolLeft?: number,
  ): void;
  /** "Gets a strength of N this combat" (frame-scoped). */
  setCombatStrength(play: CardPlayFrame, value: number): void;
  /** "Gets +N strength this combat" — additive, whole-combat. */
  addCombatStrength(play: CardPlayFrame, amount: number): void;
  addCombatHandStrikeDamage(play: CardPlayFrame, amount: number): void;
  addCombatStrikeDamage(play: CardPlayFrame, amount: number): void;
  /** Add strength that grows by the given amount each later round, starting now. */
  addCombatStrengthPerRound(play: CardPlayFrame, amount: number): void;
  addPotenceStrikeDamageBonus(play: CardPlayFrame, amount: number): void;
  /** "Damage from this vampire's hand strikes is aggravated this round"
   *  (Claws of the Dead, Wolf Claws). */
  setHandStrikesAggravated(play: CardPlayFrame): void;
  aggravateNextHandOrMeleeStrike(play: CardPlayFrame): void;
  /** The same, keyed on the MINION — an ability of a card in play has no
   *  CardPlayFrame (Crossbreaker). */
  setHandStrikesAggravatedFor(minion: MinionId | null): void;
  /** "Reaction cards cost +1 blood or life" (Consign to Oblivion) — a
   *  play-cost modifier for the rest of this action.
   *  docs/play-cost-design.md §2 */
  /** "This vampire can strike: burn equipment" (Heroic Might) — a strike
   *  that destroys instead of damaging; the victim's equipment card was
   *  chosen at strike time. docs/action-attachments-design.md §4 */
  chooseBurnEquipmentStrike(
    minion: MinionId,
    name: string,
    equipment: CardInstanceId,
  ): void;
  addPlayCostMod(mod: PlayCostMod): void;
  /** A play-cost modifier held by a METHUSELAH rather than by a frame or
   *  a card in play — the granting card burned itself to give it
   *  (Szlachta Assistant). docs/retainer-wave-design.md §4 */
  addSeatPlayCostMod(seat: SeatId, mod: PlayCostMod): void;
  /** "This combat, combat cards cost the OPPOSING vampire +1 blood"
   *  (Terror Frenzy superior). */
  addCombatCostModOnOpponent(play: CardPlayFrame, mod: PlayCostMod): void;
  /** "Those cards are not replaced until the end of the action"
   *  (Consign to Oblivion superior). */
  delayReplaceFor(types: PlayCostCardType[]): void;
  /** "The chosen minion cannot play reaction cards this action"
   *  (Unleashing the Bestial Soul). */
  barReactionsFrom(minion: MinionId): void;
  /** Din of the Damned: equipment grants no intercept this action. */
  barEquipmentIntercept(): void;
  /** Ghouled: put this card on the ally being recruited if the action succeeds. */
  ghoulOnSuccess(card: CardInstance, seat: SeatId): void;
  addBlindSpot(acting: MinionId, minion: MinionId): void;
  /** "The chosen minion cannot block <clan> until the end of the turn" (Destructive Secrets). */
  barMinionFromBlockingClan(minion: MinionId, clan: string): void;
  addSuccessUnlock(minion: MinionId, cardName: string, cardId: CardInstanceId): void;
  consumeSuccessUnlock(cardId: CardInstanceId): void;
  skipNextUnlockOf(cardId: CardInstanceId): void;
  /** "The opposing vampire's strikes with weapons inflict no damage this
   *  round" (Blood Fury, Blood Rage, Soul Burn) — set on the side
   *  opposite the player. docs/discipline-filtered-design.md §4 */
  addCombatEnvDamage(play: CardPlayFrame, amount: number, closeOnly: boolean): void;
  darklingRedirect(play: CardPlayFrame): void;
  preventHalfStrikes(play: CardPlayFrame): void;
  barSelfFrenzyCancelAndEndPress(play: CardPlayFrame): void;
  addInitialStrikeStrength(play: CardPlayFrame, amount: number): void;
  barOwnAdditionalStrikes(play: CardPlayFrame): void;
  barFoeStrikeThisRound(minion: MinionId): void;
  addFoeDamageTakenBonus(play: CardPlayFrame, amount: number): void;
  addFoeStrikeTax(play: CardPlayFrame, amount: number): void;
  followUpDamage(play: CardPlayFrame, amount: number): void;
  nullifyOpposingWeaponDamage(play: CardPlayFrame): void;
  /** "After combat ends, <do X>" — queue a rider on the current combat.
   *  docs/after-combat-ends-design.md §2 */
  addAfterCombatRider(rider: AfterCombatRider): void;
  /** "Put this card on this vampire / on the opposing vampire" from a
   *  combat card that is not a strike (Wall of Filth, Disarm). Returns
   *  the bearer, or null when there is none left to attach to — a
   *  combatant can be burned before End of Round runs (p. 32).
   *  docs/combat-attachments-design.md §2 */
  attachInCombat(
    play: CardPlayFrame,
    to: "self" | "opposing" | "anyInCombat" | "gunOnSelf",
    statics: PermanentStatics,
    tags: string[],
    extra?: { counters?: number; bearerId?: MinionId; againstSeat?: SeatId },
  ): MinionId | null;
  /** "Put this card in play and move up to N blood from the opposing
   *  vampire to this card" (Morbidity) — the store is the entry's
   *  counters. docs/combat-attachments-design.md §6 */
  storeCombatBlood(play: CardPlayFrame, amount: number): void;
  /** "…and send them to torpor" (Disarm) — a vampire sent to torpor
   *  outside the damage pipeline; an ally is burned instead, as
   *  `strikeIncapacitate` already reads it (p. 22). */
  sendToTorpor(minion: MinionId): void;
  /** "…to prevent that vampire from going to torpor" (Minor Boon): clears
   *  `torporPending` and fires `onTorporPrevented`. */
  preventTorpor(minion: MinionId): void;
  /** "Prevent all damage from the opposing minion's strikes this round"
   *  (Rolling with the Punches superior). */
  preventAllFromOpponentThisRound(play: CardPlayFrame, disciplines: string[]): void;
  /** "Prevent all damage from the opposing minion's NEXT STRIKE" — the
   *  printed clause behind King of the Mountain [for] and Superior Mettle,
   *  armed from the damage-resolution window so the item already on the
   *  queue is covered as well as a later sub-strike in the same round.
   *  `destroyMeleeWeapon` is "if the strike was made with a melee weapon,
   *  that weapon is destroyed". */
  preventOpposingStrike(args: { destroyMeleeWeapon?: boolean }): void;
  /** "…if the opposing minion inflicts damage with a HAND STRIKE this
   *  round (even if the damage is prevented), he or she takes an equal
   *  amount of damage during strike resolution as well" (King of the
   *  Mountain [FOR]). Armed before strikes. */
  armHandStrikeReflection(): void;
  /** "During the press step each round, draw N card(s). Discard down to
   *  your hand size afterward" (Improvised Tactics [aus]) — armed before
   *  the round, paid at the press step. */
  armPressStepDraw(play: CardPlayFrame, count: number): void;
  /** "…each round of this combat, this vampire may burn N blood to prevent
   *  all damage from the opposing minion's initial strike for that round"
   *  (Superior Mettle [FOR]). */
  grantInitialStrikeShield(play: CardPlayFrame, bloodCost: number): void;
  /** "[PRE] …burns N blood to burn a retainer employed by the opposing
   *  minion" (Mask Empathy) — the before-range half; `retainer` is the
   *  attached card chosen in the option id, revalidated here because the
   *  retainer may have left play in between. */
  burnOpposingRetainer(
    play: CardPlayFrame,
    retainer: CardInstanceId | null,
    bloodCost: number,
  ): void;
  /** "[pot] Move N blood from the blood bank to a YOUNGER vampire in your
   *  uncontrolled region" (Street Cred). Asks which one only when the seat
   *  has a choice; `youngerThanActor` filters the candidates by capacity. */
  bloodBankToUncontrolled(
    play: CardPlayFrame,
    amount: number,
    youngerThanActor?: boolean,
    sect?: Sect,
  ): void;
  /** "[ani] The diablerie is canceled and the diablerist burns 1 blood"
   *  (Crimson Fury basic) — the victim plays it from the
   *  diablerie.beingDiablerized window. burnDiablerist is the blood the
   *  diablerist will lose after the window closes if this is the card that
   *  resolved. */
  cancelDiablerie(play: CardPlayFrame, burnDiablerist: number): void;
  /** "[ANI] Burn both the diablerist and this vampire. (The diablerie is
   *  still considered successful.)" (Crimson Fury superior) — the victim
   *  plays it from the same window. The normal DiablerieCommitted event
   *  and blood hunt still happen; the diablerist is burned in addition. */
  burnBothDiablerie(play: CardPlayFrame): void;
  /** "…takes N UNPREVENTABLE damage during the PRESS STEP each round"
   *  (Drawing Out the Beast superior) and its close-range-strike-gated
   *  sibling (Necrosis [THN]). */
  armPressStepDamage(amount: number, opts?: { ifCloseStrikeThisRound?: boolean; combat?: boolean; vampireOnly?: boolean; fromFrenzy?: boolean }): void;
  /** "The opposing minion cannot use additional strikes this round"
   *  (Rigor Mortis). */
  barOpponentAdditionalStrikes(): void;
  /** "…once each round this combat, you may cancel a maneuver used by the
   *  opposing minion" (Rigor Mortis [THN]) — arms a charge. */
  armManeuverCancel(): void;
  /** "This round, this vampire is IMMUNE TO NON-AGGRAVATED DAMAGE"
   *  (Bloodform [VIC]): `amount: null` is immunity, a number is a
   *  per-round prevention rate. */
  shieldNonAggravatedRound(amount: number | null): void;
  /** "…this vampire … CANNOT STRIKE this round" (Bloodform [VIC]). */
  barSelfStrikeThisRound(): void;
  /** "The opposing vampire enters combat with <chosen>" — the follow-up
   *  half of a "strike: combat ends" (Blissful Agony [VAL]). */
  armCombatEndsFollowup(chosen: string): void;
  /** "If the range is close, this vampire burns N blood to put this card on
   *  the opposing minion and lock them" — the attach half of a
   *  "strike: combat ends" (Serpent's Numbing Kiss [PRE][SER]). */
  armCombatEndsAttachment(cfg: {
    bloodCost: number;
    statics: PermanentStatics;
    tags: string[];
    lockVictim: boolean;
    burnInVictimUnlock: boolean;
  }): void;
  /** "…if any damage is successfully inflicted on this vampire in a round,
   *  the opposing minion cannot press / use additional strikes THAT round"
   *  (Sympathetic Agony). Armed by the card, fired at infliction. */
  armPressBarIfDamaged(opts: { additionalStrikes: boolean }): void;
  /** "This combat, the opposing minion cannot maneuver / press / use
   *  equipment" (Terror Frenzy). */
  restrictCombatOpponent(
    play: CardPlayFrame,
    r: {
      maneuver: boolean;
      press: boolean;
      equipment: boolean;
      additionalStrikes?: boolean;
      strengthPenalty?: number;
      maneuverToClose?: boolean;
      maneuverToLong?: boolean;
      pressToContinue?: boolean;
      pressToEnd?: boolean;
      vampireOnly?: boolean;
    },
  ): void;
  /** Grant N additional strikes this round (Blur etc.); a "(limited)"
   *  source consumes the one-per-round allowance (p. 32). */
  grantAdditionalStrike(play: CardPlayFrame, count: number, limited: boolean): void;
  /** "1 additional ranged strike: BURN WEAPON" (Voracious Vermin
   *  superior) — grants the SPECIFIED strike that the extra sub-round
   *  will offer, alongside the extra strike itself.
   *  docs/cheap-tail-design.md §4 */
  grantBurnEquipmentStrike(play: CardPlayFrame, weaponOnly?: boolean): void;
  /** "…they get an optional additional strike (limited)" — as
   *  `grantAdditionalStrikeTo`, but the striker may decline it. */
  grantOptionalAdditionalStrikeTo(minion: MinionId): boolean;
  /** "…treat aggravated damage as normal damage until the end of combat" (Chill of Oblivion) — for a minion, from a card in play. */
  treatMinionAggravatedAsNormalInCombat(minion: MinionId): void;
  /** "1 additional strike: DODGE" (Wind Dance superior) — the additional
   *  sub-round's strike is forced to this kind, not merely offered.
   *  docs/ledger-closeout.md §3 */
  forceAdditionalStrike(play: CardPlayFrame, kind: StrikeKind): void;
  /** "…additional strike: hand strike at +N damage" (Meia Lua): the bonus on
   *  the forced extra hand strike only. */
  addForcedAdditionalHandBonus(play: CardPlayFrame, amount: number): void;
  /** A specified strike granted to a combatant by a card IN PLAY — "once
   *  each combat, this Ravnos can strike: dodge" (Treasured Samadji).
   *  Spent when taken. docs/weapon-riders-design.md §1 */
  grantStrikeToMinion(minion: MinionId, grant: GrantedStrike): void;
  /** "Gains blood equal to the amount of blood LOST by the opposing
   *  vampire to damage this round" (Taste of Vitae).
   *  docs/last-combat-design.md §2 */
  gainOpposingBloodLost(play: CardPlayFrame): void;
  /** "…and their initial strike that round must be with this weapon"
   *  (Sniper Rifle) — the .44 ruling's commitment, set from a card in
   *  play rather than by a maneuver. docs/weapon-riders-design.md §3 */
  commitStrikeTo(minion: MinionId, cardId: CardInstanceId): void;
  /** "Set the range for the first round of the resulting combat to long"
   *  (Sniper Rifle). */
  setCombatRange(range: "close" | "long"): void;
  /** "1 optional press, only usable to CONTINUE combat, each combat"
   *  (Righteous Blade) — a restricted credit, spent before a general one.
   *  docs/weapon-riders-design.md §4 */
  grantContinueOnlyPress(minion: MinionId, count: number): void;
  /** "1 optional press, only usable to end combat", this round. */
  grantEndOnlyPressRound(play: CardPlayFrame): void;
  /** The same credit from a card in play, which has no play frame. */
  grantEndOnlyPressToMinion(minion: MinionId): void;
  /** Equip a combatant for free with the first weapon in the library, until
   *  this combat ends (Horrid Reality). */
  equipFirstLibraryWeapon(seat: SeatId, minion: MinionId, shuffleBack: boolean): void;
  grantFirstStrikeThisRound(play: CardPlayFrame, handAndMeleeOnly: boolean): void;
  barOpposingDodgeFirstRound(play: CardPlayFrame): void;
  nullifyOpposingWeaponDamageCombat(play: CardPlayFrame): void;
  barOpposingGrapple(play: CardPlayFrame): void;
  barOpposingStrikeCards(play: CardPlayFrame): void;
  armStrikeBurnsElectronics(play: CardPlayFrame): void;
  burnOpposingBlood(play: CardPlayFrame, amount: number): void;
  /** "Only usable if combat would end. Instead, start a new round"
   *  (Hunting the Quarry, Telepathic Tracking).
   *  docs/round-end-design.md §1 */
  startNewRound(): void;
  /** "Strikes that are not hand strikes cannot be used this round (by
   *  either combatant)" (Immortal Grapple). */
  grantContinuePressRound(minion: MinionId, count: number): void;
  grantPaidContinuePress(minion: MinionId, price: number): void;
  grappleNextRound(): void;
  immuneToAggravatedThisRound(minion: MinionId): void;
  opposingDiscardsRandom(minion: MinionId, count: number): void;
  /** Randomly burn cards from this seat's hand. Constant Revolution's
   *  simultaneous discards pass replace:false [LSJ 20090618]. */
  discardOwnRandom(seat: SeatId, count: number, replace?: boolean): void;
  longRangeCombat(minion: MinionId, opposingDiscards: number): void;
  restrictToHandStrikes(): void;
  /** "If another round of combat occurs, that round is at close range
   *  (skip the determine range step)" (Immortal Grapple superior). */
  skipNextRangeStep(): void;
  /** "If any damage from this strike is successfully inflicted, they take
   *  +N damage from this strike, and they cannot press this round"
   *  (Target Vitals). docs/round-end-design.md §3 */
  /** Play an aim card: `strikeDamage` applies to the strike now, the
   *  rider waits for the strike to actually inflict damage. */
  addAimRider(play: CardPlayFrame, rider: Omit<AimRider, "seat">, strikeDamage?: number): void;
  /** "Once each combat" for an ability that is not a prevention — the
   *  same latch `preventDamageAbility` writes with `scope: "combat"`. */
  markUsedThisCombat(cardId: CardInstanceId): void;
  /** "Once each round" — the sibling latch, emptied at the start of every
   *  round by the engine. */
  markUsedThisRound(cardId: CardInstanceId): void;
  /** The minion-addressed form of `grantAdditionalStrike`, for a card in
   *  play (which has no `CardPlayFrame`). */
  grantAdditionalStrikeTo(minion: MinionId, count: number, limited: boolean): boolean;
  /** "Ammo. … for the remainder of this combat" — load one ammo card into
   *  one gun, by the gun's card id (docs/ammo-design.md §4). */
  loadAmmo(gun: CardInstanceId, load: AmmoLoad): void;
  /** A one-shot play-cost modifier on the COMBAT frame rather than the
   *  action's (Focus the Blood). docs/before-range-attachments-design.md §3 */
  addCombatPlayCostMod(mod: PlayCostMod): void;
  /** Move a card stored on a card in play to its owner's ash heap — a
   *  magazine's round, once fired. */
  burnStoredCard(holder: CardInstanceId, cardId: CardInstanceId): void;
  /** Move a card stored on a card in play to the top or bottom of its
   *  owner's library (Maabara). docs/ash-heap-resource-design.md §3 */
  storedToLibrary(holder: CardInstanceId, cardId: CardInstanceId, to: "top" | "bottom"): void;
  /** Move a card straight from a seat's ash heap to its library
   *  (Waste Management Operation). docs/ash-heap-resource-design.md §3 */
  ashToLibrary(seat: SeatId, cardId: CardInstanceId, to: "top" | "bottom"): void;
  /** "Gains 1 optional press this combat" — a combat-persistent credit. */
  grantCombatPress(play: CardPlayFrame): void;
  /** The same per-combat press credit, from a card in play (Mob
   *  Connections) rather than a card being played. */
  grantCombatPressTo(side: "acting" | "opposing"): void;
  /** The mid-combat grants a card IN PLAY hands its bearer (Monstrous
   *  Form superior). Keyed on the minion, because an in-play ability has
   *  no `CardPlayFrame`. docs/combat-attachments-design.md §7 */
  addRoundStrengthTo(minion: MinionId, amount: number): void;
  /** "+N strength for THAT STRIKE" (Island of Yiaros). */
  addStrikeStrengthTo(minion: MinionId, amount: number): void;
  /** "+N strength THAT COMBAT" (Kasim Bayar) — combat-long, unlike
   *  `addRoundStrengthTo`. docs/crypt-wave-4.md §1 */
  addCombatStrengthTo(minion: MinionId | null, amount: number, fromFrenzy?: boolean): void;
  /** "…the opposing minion cannot use cards requiring \<disciplines\>
   *  until the end of combat" (Powder of Rigidity).
   *  docs/equip-unlocks-design.md §4 */
  banDisciplineCardsThisCombat(minion: MinionId, disciplines: string[]): void;
  /** "You get +N discard phase actions" (Sreelekha). */
  addDiscardPhaseActions(n: number): void;
  /** Spend the current Methuselah's discard phase action (Carlton Van Wyk). */
  spendDiscardPhaseAction(): void;
  /** "+1 master phase action" — `now` adds to the running master phase if
   *  it is `seat`'s turn (a master cancelled during it, Wash; Not to Be from
   *  `onMasterPhase`); `next` books it for that seat's next master phase.
   *  docs/out-of-turn-cancels-design.md §6 */
  gainMasterActions(seat: SeatId, n: number, when: "now" | "next"): void;
  /** "Look at and reorder the top N cards of your library" (Eulogio) —
   *  move one card to a position within the library. */
  moveLibraryCardTo(seatId: SeatId, cardId: CardInstanceId, position: number): void;
  /** "Move a library card from your ash heap to the BOTTOM of your
   *  library" (Mora). */
  ashHeapToLibraryBottom(seatId: SeatId, cardId: CardInstanceId): void;
  grantManeuverCreditTo(minion: MinionId, amount?: number): void;
  grantCombatPressToMinion(minion: MinionId): void;
  /** "…with 1 optional maneuver" — a combat maneuver credit. */
  grantManeuverCredit(play: CardPlayFrame, onlyToClose?: boolean, requires?: string[]): void;
  /** "This round, this vampire gets +N strength" (Obedient Flesh) — reset
   *  each round, unlike addCombatStrength. */
  addRoundStrength(play: CardPlayFrame, amount: number): void;
  /** "…and can prevent N damage" — a credit spent in the damage-resolution
   *  step, not prevention applied now. */
  /** "…can prevent N damage later this round" — `disciplines` is what the
   *  granting mode required, so `noPreventBy` can filter the credit. */
  grantPreventCredit(play: CardPlayFrame, amount: number, disciplines?: string[]): void;
  /** "+N damage each strike with that weapon" for the rest of this combat. */
  addWeaponRider(play: CardPlayFrame, weapon: string, damage: number, aggravated: boolean): void;
  /** Eyes of Blades [AUS][CEL]: retainer damage on this vampire has no effect this round. */
  immuneToRetainersThisRound(play: CardPlayFrame): void;
  /** "This vampire treats aggravated damage as normal damage for the
   *  remainder of this round" (Skin of Night). */
  /** "Unlock this vampire at the end of the turn" (Zephyr basic). */
  oweUnlockAtEndOfTurn(minion: MinionId): void;
  /** "Unlock the target minion during the next discard phase" (Cleansing
   *  Ritual [OBE]) — owed on the minion, paid once by the discard-phase
   *  sweep, with no blood cost. */
  oweUnlockAtNextDiscardPhase(minion: MinionId): void;
  /** "Remove the top card of that Methuselah's crypt from the game"
   *  (Innocent Bystander). */
  removeTopOfCryptFromGame(seat: SeatId): void;
  /** "This vampire's strikes may not be dodged this round" (Sanguinary Wind). */
  setStrikesUndodgeableRound(play: CardPlayFrame): void;
  /** "Instead, the opposing minion chooses his or her strike first." */
  swapStrikeOrder(): void;
  /** "…if another round of combat starts, you get +N hand size." */
  oweHandSizeNextRound(seat: SeatId, amount: number): void;
  treatAggravatedAsNormal(play: CardPlayFrame, scope?: "round" | "combat"): void;
  flashGrenadeImmune(play: CardPlayFrame, scope?: "round" | "combat"): void;
  maneuverNextRound(play: CardPlayFrame, count?: number): void;
  /** The same at ONE STRIKE's scope, marked on the damage items
   *  (Adaptability basic). docs/aggravated-damage-design.md §3 */
  treatOpposingStrikeAggravatedAsNormal(play: CardPlayFrame): void;
  /** "Prevent all AGGRAVATED damage from the opposing minion's strike"
   *  (Adaptability superior) — normal damage from it still lands. */
  preventAllAggravatedFrom(play: CardPlayFrame): void;
  /** "…for the remainder of this COMBAT, this vampire's hand damage is
   *  aggravated" (Bone Spur superior). §2 */
  setHandStrikesAggravatedForCombat(play: CardPlayFrame, melee?: boolean): void;
  /** "This combat, this vampire can prevent N damage EACH ROUND" (Bear's
   *  Skin superior, Tranquility Shield) — a rate that refreshes, unlike
   *  the credit above. docs/round-recurring-combat-design.md §2 */
  grantPreventEachRound(play: CardPlayFrame, amount: number, disciplines?: string[]): void;
  /** "This combat, <X> takes N damage each round" (Carrion Crows, Weather
   *  Control) — installed and fired once immediately. §3 */
  addRoundDamage(
    play: CardPlayFrame,
    r: Omit<CombatRoundDamageRider, "from" | "startRound">,
  ): void;
  /** Queue the environmental damage selected by a delayed combat-card
   *  trigger for the current strike-resolution phase. */
  addInitialStrikeDamage(args: { cardId: CardInstanceId; minion: MinionId; amount: number }): void;
  /** "…if a damage is inflicted on this vampire in a round, any
   *  additional damage that round is automatically prevented" (Flesh of
   *  Marble). §5 */
  setAutoPreventAfterFirst(play: CardPlayFrame, aggravated: boolean): void;
  /** "Frenzy cards cannot be used on this vampire this combat; cancel the
   *  effects of those already used on them" (Tranquility Shield). §6 */
  shieldFromFrenzy(play: CardPlayFrame, cancelPrior?: boolean): void;
  /** Prevent damage on the currently-resolving pending damage. */
  preventDamage(play: CardPlayFrame, amount: number, destroyMeleeWeapon?: boolean, spill?: boolean): void;
  /** Grant a press credit spendable in this round's press step. */
  /** "You gain the Edge" (Esteem) / "the chosen Methuselah gets the Edge"
   *  (Regaining the Upper Hand). docs/the-edge-design.md §2 */
  takeEdge(seat: SeatId): void;
  /** "Burn the Edge to …" (Leverage) — a no-op if this seat does not hold
   *  it, which the option gate has already made impossible. */
  burnEdge(seat: SeatId): void;
  /** A title granted outright, with its city (Blood Siege). */
  putTitle(minion: MinionId, title: VampireTitle, city?: string): void;
  /** "Control of that vampire does not change" (The Diamond Thunderbolt). */
  restoreControl(minion: MinionId, to: SeatId): void;
  /** The vampire card stored face down on `holder` returns to the ready
   *  region (Père Lachaise). */
  reviveStoredVampire(holder: CardInstanceId, controller: SeatId): void;
  /** "…takes the next turn" (Last Stand). */
  setNextTurn(seat: SeatId): void;
  /** Move an unawarded Trophy in play onto a vampire (p. 41). */
  awardTrophy(cardId: CardInstanceId, minion: MinionId): void;
  /** "That Methuselah yields" (Praxis Solomon). */
  yieldContest(seat: SeatId, what: "card" | "title", id: string): void;
  /** Clio's Kiss: the other Methuselahs holding a copy in a contest this
   *  seat is in, and the "contest ends now" win. */
  contestRivals(seat: SeatId, vampiresOnly: boolean): Array<{ mine: CardInstanceId; seat: SeatId; theirs: CardInstanceId }>;
  winContestNow(seat: SeatId, cardId: CardInstanceId): void;
  /** "Skip his or her entire turn" (First Tradition: The Masquerade). */
  skipTurn(): void;
  /** "You cannot gain the Edge this action; if you would get the Edge, it
   *  is burned instead" (Leverage). docs/the-edge-design.md §3 */
  suppressEdgeGainThisAction(): void;
  setNextRoundRange(range: "close" | "long"): void;
  unlockAtEndOfTurn(minion: MinionId): void;
  grantPress(play: CardPlayFrame): void;
  /** "If the opposing minion's strike successfully inflicts any damage on
   *  this minion this round, the opposing minion gets an optional press"
   *  (Backstep). docs/cancel-in-combat-design.md §4 */
  grantPressToStrikerIfDamaged(play: CardPlayFrame): void;
  /** Cancel the card whose as-played window we are in (p. 7). With
   *  refund, its already-paid cost is returned (Sudden Reversal). */
  cancelPendingCard(refundCost: boolean, frame?: CardPlayFrame): void;
  /** "(Cost is still paid)" (Meditative Grove) when the pending card is an
   *  ACTION card, whose cost is otherwise deferred to resolution (p. 27)
   *  and never paid once it is cancelled (p. 16). Card text wins (p. 16).
   *  A no-op for any other card, which paid as it was played. */
  payPendingActionCost(): void;
  /** Grant bonus votes in the current referendum. `to` says WHOSE they
   *  are, and every caller must say: "this vampire gets +2 votes" is the
   *  vampire's, cast with its group (p. 28, p. 47), where "you get +3
   *  votes" is the Methuselah's, a source of its own keyed by the granting
   *  card. `direction` is what the granting CARD printed: "+3 votes against
   *  the referendum" (Protected District) cannot be cast for it. Omitted
   *  means "any". docs/vampire-votes-design.md §4.1 */
  grantVotes(to: VoteGrantTo, amount: number, direction?: keyof VoteGrants): void;
  /** "When a vampire votes in this referendum, lock him or her" (Disarming
   *  Presence); `exceptSeat`'s vampires are spared. */
  lockVampiresOnVote(exceptSeat?: SeatId): void;
  /** "Any <sect> vampire older than <target> can lock to cancel <target>'s
   *  votes and ballots" (Emissary). */
  offerVoteCancel(target: MinionId, sect: Sect, olderOnly: boolean): void;
  /** "If this vampire blocks, it gets N maneuvers/presses in the resulting
   *  combat" (Spirit's Touch). */
  grantBlockerCombatRider(
    minion: MinionId,
    riders: {
      maneuver?: number;
      press?: number;
      noStrikeFirstRound?: boolean;
      strength?: number;
      maneuverOrPress?: number;
      playCostMod?: PlayCostMod;
      prevent?: number;
      noEquipment?: boolean;
      unlockForBlood?: number;
      combatEndsStrike?: boolean;
      stealBloodStrike?: number;
      unlockOnCombatEndsIfOpposingAllyOrYounger?: boolean;
      setRange?: "close" | "long";
      opponentSkipNextUnlock?: boolean;
      foeBarredDisciplines?: string[];
    },
  ): void;
  /** "This vampire unlocks and attempts to block" (Sense the Savage Way) —
   *  unlock + queue a forced block with an optional intercept bonus and an
   *  optional "if it did not block" penalty (Dogged Pursuit). */
  unlockAndAttemptBlock(
    minion: MinionId,
    opts: {
      interceptBonus?: number;
      bloodCost?: number;
      withoutUnlock?: boolean;
      noBlockPenalty?: { kind: "lock" } | { kind: "attach"; cardId: CardInstanceId; cardName: string };
    },
  ): void;
  /** Coterie Tactics: two vampires attempt to block together. */
  jointBlockAttempt(reactor: MinionId, partner: MinionId): void;
  /** Coterie Tactics: pick which of the two is the blocking vampire. */
  chooseJointBlocker(chosen: MinionId): void;
  /** "Unlock this vampire" (Guard Dogs) — unlock so the controller can then
   *  block through the normal flow. */
  unlockReactingMinion(minion: MinionId): void;
  /** Wake `minion` for this action; `only` limits the wake to blocking and
   *  to reaction cards requiring that Discipline. Pays Burden the Mind. */
  wakeMinion(minion: MinionId, only?: string): void;
  /** "During this action, this vampire can burn 1 blood for +1 intercept"
   *  (Eyes of the Wild) — a repeatable, action-scoped grant. With `pool`,
   *  "once this action you may burn 1 pool to give that vampire +1
   *  intercept" (Special Report): paid by `pool.payer`, spent after one use. */
  grantBurnForIntercept(minion: MinionId, pool?: { payer: SeatId; source: string }, onceOnly?: string): void;
  /** Pay out a successful HUNT action: `printed` blood (1 for the basic
   *  hunt, the card's number for a hunt action card) plus every "+N hunt",
   *  stolen from the target on a Ⓓ hunt, and — only if blood was gained —
   *  mark the hunt successful and fire what keys to that
   *  [LSJ 20050720-2]. docs/hunt-success-design.md §1 */
  payHunt(af: ActionFrame, printed: number): void;
  /** Hold a card played as a bleed modifier until the action resolves
   *  (Fever Pitch superior). See `ActionFrame.heldAfterResolution`. */
  holdAfterResolution(entry: NonNullable<ActionFrame["heldAfterResolution"]>[number]): void;
  /** Mark a card-in-play's "once each action" ability as used (Under
   *  Siege) — action-scoped. */
  markInPlayAbilityUsed(cardId: CardInstanceId): void;
  /** "If this vampire blocks, put this card on the acting minion; you still
   *  control it" (Melange). */
  attachToActorOnBlock(minion: MinionId, cardId: CardInstanceId, cardName: string, seat: SeatId, onActor?: PermanentStatics): void;
  lockIfNoBlock(minion: MinionId): void;
  noLockIfBlocks(minion: MinionId): void;
  attachToReactor(minion: MinionId, cardId: CardInstanceId, cardName: string, seat: SeatId, statics: PermanentStatics): void;
  attachToActorNow(cardId: CardInstanceId, cardName: string, seat: SeatId, statics: PermanentStatics): void;
  setActorToTorporAfterAction(): void;
  registerBurnIfBleedZero(): void;
  /** Add/remove generic counters on a card in play (counter cards). */
  addCounters(cardId: CardInstanceId, amount: number): void;
  removeCounters(cardId: CardInstanceId, amount: number): void;
  /** "Control can change through game effects" (p. 16 —
   *  docs/control-change-design.md): move a minion, or a card in play, to
   *  another Methuselah. Ownership is untouched. */
  changeMinionControl(minion: MinionId, to: SeatId): void;
  /** Replace the defender of the combat just entered (Ohoyo Hopoksia). */
  swapDefender(guard: MinionId): void;
  /** Free Fight: lock the Brothers and let them trade places this combat. */
  startTagTeam(play: CardPlayFrame, members: MinionId[], press: boolean): void;
  /** Free Fight: `next` becomes the combatant in its Brother's place. */
  swapCombatant(cardId: CardInstanceId, next: MinionId): void;
  /** "Take control of them UNTIL THE END OF YOUR TURN" (Puppet Master
   *  superior) — `changeMinionControl` plus the return address, honoured
   *  in `endTurn`. docs/taking-actions-design.md §3 */
  /** `until` defaults to `"endOfTurn"`, which is what every borrow in the pool
   *  meant before "…until your next unlock phase" arrived (Malkavian Dementia).
   *  docs/borrowed-minions-design.md §2 */
  borrowMinion(
    minion: MinionId,
    to: SeatId,
    until?: "endOfTurn" | "borrowerUnlock" | "endOfNextAction",
    opts?: { mustBleedOnLoan?: boolean },
  ): void;
  changePermanentControl(cardId: CardInstanceId, to: SeatId, opts?: { skipRelocate?: boolean }): void;
  /** The Methuselah controlling a card in play, or null if it has left. */
  controllerOfEntry(cardId: CardInstanceId): SeatId | null;
  /** Add/remove a seat's corruption counters on a minion. */
  addCorruption(minion: MinionId, seat: SeatId, amount: number): void;
  removeCorruption(minion: MinionId, seat: SeatId, amount: number): void;
  /** Named counters on a minion that belong to no Methuselah (hostage
   *  counters, nightmare counters). Removal clamps at 0. */
  addMinionCounters(minion: MinionId, kind: string, amount: number): void;
  /** "Stun a minion": lock them and put a stun counter on them. A minion
   *  with one or more stun counters does not unlock as normal at the
   *  beginning of their controller's unlock phase, and the counters they
   *  held at the beginning of that turn are burned during it.
   *  Owner ruling 2026-08-31 — docs/stun-design.md */
  stun(minion: MinionId): void;
  /** "Non-<sect> vampires cannot cast votes or ballots this referendum"
   *  (Closed Session, Private Audience; p. 28). */
  restrictReferendumVotes(sect: Sect): void;
  /** "Vampires who do not follow the Path of \<x\> get −1 vote" (Absolute
   *  Tyranny superior) — a per-vampire modifier on this referendum's vote
   *  counts, clamped at zero where votes are counted.
   *  docs/path-cards-design.md §4 */
  modifyAllReferendumVotes(amount: number, exceptPath?: string, notSect?: Sect, only?: { clan?: string; sect?: Sect }): void;
  addVoteCoalition(leader: MinionId, clan: string, amount: number): void;
  /** "The acting vampire's votes are doubled when tallying results". */
  doubleReferendumVotes(minion: MinionId): void;
  banCorruptedVoters(): void;
  /** "Burn 1 of your corruption counters from a blocking minion to have
   *  their block attempt fail" (Enchanting Gaze). */
  /** "That block attempt fails and the blocking minion cannot attempt to
   *  block this action again" (Elder Impersonation, Relentlessness). */
  failBlockAttempt(opts?: {
    blocker?: { kind?: "vampire" | "ally"; sect?: Sect; notSect?: Sect; allyOrYounger?: boolean };
    lockBlocker?: boolean;
    barController?: boolean;
    hold?: { card: CardInstance; seat: SeatId; name: string };
    afterBlocked?: boolean;
  }): void;
  /** The minion attempting to block right now, if any. */
  attemptingBlocker(): MinionId | null;
  /** "…does not unlock as normal during their next unlock phase." */
  skipNextUnlock(minion: MinionId): void;
  /** "The blocking minion gets -N intercept", played by the acting
   *  minion against the current blocker. */
  modifyBlockerIntercept(delta: number, source: string): void;
  corruptFailBlock(seat: SeatId): void;
  /** "If the bleed is successful, burn 2 of your corruption from a minion of
   *  the target to unlock" (Revelation of the Serpent). */
  registerCorruptionUnlock(minion: MinionId, seat: SeatId, cardId: CardInstanceId): void;
  /** "X cannot block this action" — allies/vampires/titled outright, or a
   *  chosen vampire by id (Seduction, Visions of Gehenna; p. 26). */
  restrictBlocking(
    who: "allies" | "nonZombieAllies" | "vampires" | "titled" | "untitled" | "chosen" | "all",
    chosen?: MinionId,
  ): void;
  /** "Minions [without X] must burn 1 blood [or life] to attempt to block
   *  this action" (docs/block-tax-design.md). Cumulative. */
  imposeBlockCost(
    cost: { amount: number; payWith: "blood" | "bloodOrLife"; exemptDiscipline?: string },
    source: string,
  ): void;
  /** "Minions get -1 intercept" — action-wide, unlike modifyBlockerIntercept,
   *  which pushes down the minion currently attempting the block. */
  modifyAllIntercept(
    delta: number,
    source: string,
    appliesTo?: "vampire" | "ally",
    exemptDisciplines?: string[],
  ): void;
  /** "Allies and younger vampires get −1 intercept" (Perfect Paragon
   *  superior) — the same event with a two-clause filter; the English
   *  "and" is a UNION. docs/opposing-statics-design.md §1 */
  modifyFilteredIntercept(
    delta: number,
    source: string,
    filter: {
      kinds?: Array<"vampire" | "ally">;
      younger?: boolean;
      sects?: Sect[];
      /** Union arms: Dementation, mortal or mage (The Ailing Spirit). */
      disciplines?: string[];
      tags?: string[];
      capacityAtMost?: number;
      corrupted?: boolean;
    },
  ): void;
  /** "If this vampire is blocked, they get X in the resulting combat"
   *  (Beast Meld, Invigorate) — the acting-minion mirror of
   *  grantBlockerCombatRider. */
  grantActorCombatRider(riders: {
    prevent?: number;
    strength?: number;
    /** Optional first-round before-range strength (Show of Force). */
    optionalStrength?: number;
    maneuver?: number;
    press?: number;
    handStrikesAggravated?: boolean;
    /** "All damage inflicted on vampires during the resulting combat is
     *  aggravated" (Dawn Operation) — symmetric, and combat-long. */
    combatAggravated?: boolean;
    longManeuver?: number;
    /** "…and cannot use equipment during the resulting combat" (Form of
     *  the Bat) — the actor restricting itself. */
    noEquipment?: boolean;
    maneuverOrPress?: number;
    firstRoundManeuver?: number;
    combatEndsFirstRound?: boolean;
    foeNoManeuver?: boolean;
    firstRoundLong?: boolean;
    foeNoCombatEnds?: boolean;
    /** "…the BLOCKING minion gets N optional presses during the first round of the resulting combat" (Dive Bomb). */
    foeFirstRoundPress?: number;
  }): void;
  /** "If a vampire is currently attempting to block, they can cancel their
   *  block attempt" (Dawn Operation) — offers the blocking seat a way out
   *  in its own impulse. A no-op with no attempt underway. */
  offerBlockerCancel(anyMinion?: boolean): void;
  /** "Lock this vampire and the blocking minion, and queue a combat
   *  between them" (Hedonism) — neither is the acting minion, and the
   *  combat waits until this action is off the stack. */
  /** A combat between two minions, entered after the action pops —
   *  optionally carrying an after-combat rider, which is how Yawp Court
   *  charges its own vampire for a failed ambush.
   *  docs/crypt-and-uncontrolled-design.md §5 */
  queueCombat(a: MinionId, b: MinionId, outcome?: AfterCombatRider): void;
  /** Queue a new combat after the current combat, not after the action. */
  queueCombatAfterCurrent(): void;
  /** Hedonism's whole effect: fail the current block attempt, lock the
   *  interposing vampire and the blocker, and (inferior only) queue the
   *  combat between them. */
  interposeOnBlocker(interposer: MinionId, combat: boolean, leaveBlockerUnlocked?: boolean): void;
  /** "Give the next X actions minions you control perform this turn +1
   *  stealth" (Veil the Legions superior). */
  grantStealthCharges(seat: SeatId, count: number): void;
  /** Transient, set only for the synchronous `onEnterPlay` call: true
   *  when the entering card arrived through the equip pipeline
   *  (`enterPermanent`), false when it was merely put into play
   *  (`putPermanentInPlay` and kin) — the line Shilmulo Tarot's
   *  [LSJ 20090506] draws. Never part of the serializable state.
   *  docs/library-search-design.md §12 */
  enterPlayEquipped?: boolean;
  /** "The first referendum a \<sect\> vampire you control calls on this
   *  turn passes automatically" (Día de los Muertos).
   *  docs/politics-locations-design.md §4 */
  armAutoPassReferendum(seat: SeatId, cond?: { sect?: Sect; thisTurnOnly?: boolean }): void;
  /** "Only one <card> can be played at superior each turn". */
  recordSuperiorPlay(seat: SeatId, card: string): void;
  // Referendum interference (docs/abstain-gate-design.md):
  /** "Force a vampire to abstain (this cancels their votes and ballots)" —
   *  removes votes already cast AND bars them from casting again. */
  forceAbstain(minion: MinionId): void;
  /** "Change the votes and ballots of a vampire to votes and ballots of
   *  your choice" — turns its cast votes and fixes its direction;
   *  `forceCast` also casts its group now (Distant Friend superior).
   *  docs/vote-changing-design.md §2 */
  changeVotes(minion: MinionId, inFavor: boolean, forceCast?: boolean): void;
  /** "Cancel the referendum" — it never resolves, and the calling card
   *  goes back to its owner's hand rather than burning. */
  /** `by`: the cancelling card, whose name the referendum card's owner sees on the discard-down choice. */
  cancelReferendum(by?: { name: string; id: CardInstanceId }): void;
  /** "…have the referendum fail" — it DOES resolve, as a failure. */
  failReferendum(): void;
  /** Whether the political action card that called the current referendum
   *  prints "requires a titled vampire" (Confusion of the Eye [OBF]). */
  referendumRequiresTitled(): boolean;
  /** "…have the action fail" (Yoruba Shrine) — no cost paid, no effect. */
  /** Whether the named card is a master card. */
  isMasterCardName(name: string): boolean;
  failAction(): void;
  /** If the current action is blocked, every round of the combat is close. */
  closeCombatIfBlocked(): void;
  noMoreModifiers(): void;
  grantCancelReaction(minion: MinionId, disciplines: string[], bloodCost: number, source: string): void;
  grantBlockerPenalty(minion: MinionId, source: string): void;
  poolIfSuccess(seat: SeatId, amount: number): void;
  lockCloseIfBlocked(): void;
  returnActionCard(): void;
  lockOnSuccess(minion: MinionId): void;
  grantNextActionStealth(minion: MinionId, amount: number, source: string): void;
  actingEveryCombat(riders: { strength?: number; prevent?: number; longRange?: boolean; handDamage?: number; handAggravated?: boolean }): void;
  /** "The action ends (unsuccessfully)" before block resolution: the
   *  pending block attempt is CANCELLED, not failed, so the blocker is
   *  not locked for blocking (p. 47). docs/end-action-design.md §3 */
  endAction(args?: { unlockActor?: boolean; lockBlocker?: boolean; blockDoesNotHappen?: boolean; cancel?: boolean }): void;
  /** Cancel a queued follow-up combat (Obedience LSJ 19991025). */
  cancelQueuedCombat(): void;
  /** "…cannot perform the same action again this turn" — for the acting
   *  minion, or for every minion of the acting Methuselah. */
  barRepeatAction(scope: "minion" | "seat"): void;
  /** "That vampire cannot attempt the same action again this turn", said of
   *  the action CARD still pending in the as-played window (Denial of
   *  Aphrodite's Favor): bars the card's name for the minion playing it. */
  barRepeatPendingAction(): void;
  /** "…cannot play that card again this action" (Shape Mastery), said of the
   *  card still pending in the as-played window. */
  barPendingCardName(): void;
  /** "Minions who attempt to block this action and fail become locked
   *  before action resolution" (Faceless Night) — from now on, never
   *  retroactively (p. 48). */
  lockFailedBlockers(): void;
  /** "Prevent N damage to a minion or retainer in combat" played by a
   *  vampire NOT in that combat — the victim is named, not assumed.
   *  docs/outside-combat-design.md */
  preventDamageFor(minion: MinionId, amount: number): void;
  /** Prevent all pending packets from the opposing minion's current strike. */
  preventOpposingStrikeDamage(minion: MinionId, disciplines: string[]): void;
  /** Prevent up to amount of non-aggravated damage from the current opposing strike. */
  preventNonAggravatedOpposingStrikeDamage(minion: MinionId, amount: number): void;
  /** "End a combat involving another minion you control", from outside it
   *  (Saulot's Guiding Wisdom). End of Round still runs (p. 32). */
  endCombatFromOutside(): void;
  /** Lock this vampire and send it to torpor once the combat is really over
   *  (Rötschreck). docs/declared-strike-window-design.md §3 */
  torporAfterCombat(minion: MinionId): void;
  /** The current block, once it succeeds, fights no combat and leaves the
   *  blocker unlocked. */
  cancelCombatOnBlock(keepBlockerLocked?: boolean): void;
  /** Vial of Garou Blood's effect on its drinker for the rest of combat. */
  drinkCombatVial(minion: MinionId): void;
  /** Move a card to the opposing minion as shackles. */
  shackleMinion(cardId: CardInstanceId, from: MinionId, to: MinionId): void;
  /** "…once results are tallied" — an effect that outlives the tally. */
  addPostTally(effect: NonNullable<ReferendumFrame["postTally"]>[number]): void;
  /** "…after the referendum effects are applied" — an effect that waits for
   *  the WHOLE effect of a passed referendum, every choice it raises
   *  included. docs/referendum-outcomes-design.md §4.1 */
  addAfterEffect(effect: ReferendumAfterEffect): void;
  /** "The referendum fails" (Vox Domini) — at ONCE: polling ends, the votes
   *  already cast stay, and the referendum is tallied as a failure.
   *  `failReferendum` alone lets polling finish (Yoruba Shrine). */
  endPollingAndFail(): void;
  /** "Cannot play reaction cards, block or cast votes or ballots this
   *  turn" (Expulsion). */
  expelMinion(minion: MinionId): void;
  /** "During this action, minions cannot unlock" (The Sleeping Mind). */
  preventUnlockDuringAction(): void;
  /** "This vampire takes N unpreventable environmental aggravated damage
   *  after action resolution" (Daring the Dawn). */
  damageAfterAction(
    minion: MinionId,
    amount: number,
    aggravated: boolean,
    /** "…can burn N blood to be immune to this damage" (Rutor's Hand
     *  superior): the offer travels with the damage, because the question
     *  must be asked before it lands. */
    optOut?: { blood: number; cardName: string; cardId: string },
  ): void;
  /** Environmental damage outside combat — `source: null`, no prevention
   *  window (p. 31). The one place after-resolution damage is applied, so
   *  a card answering a pay-to-opt-out question lands it the same way the
   *  engine would have (docs/ledger-closeout.md §10). */
  /** Run `fn` so every Dual Form copy it sends to torpor goes together [LSJ 20050805]. */
  torporTogether(fn: () => void): void;
  applyEnvironmentalDamage(
    minion: MinionId,
    amount: number,
    aggravated: boolean,
    inflictedBy?: MinionId,
    provenance?: { weapon?: boolean },
  ): void;
  queueFollowupCombat(acting: MinionId, opposing: MinionId, riders?: RushRiders): void;
  queueCoordinateAttacks(minion: MinionId, foe: MinionId, maneuver: boolean): void;
  followupCombatPending(): boolean;
  damageAfterThisCombat(minion: MinionId, amount: number): void;
  /** "The opposing minion cannot strike: dodge / combat ends this round". */
  barOpposingStrikeRound(play: CardPlayFrame, kind: "dodge" | "combatEnds"): void;
  /** "Continue the action as if unblocked" (Go-getter superior) — flags
   *  the action frame; the engine runs its success effects (and not its
   *  tail) when the after-resolution window closes.
   *  docs/ledger-closeout.md §11 */
  continueActionAsUnblocked(opts?: { reopenBlocks?: boolean }): void;
  /** "Only usable when a minion you control would successfully block. The
   *  action resolves as if unblocked instead" (Lesser Boon) — flags the
   *  attempt underway; `resolveBlockAttempt` then neither succeeds nor
   *  fails it and sends the action to state C. docs/boons-design.md §2 */
  resolveBlockAsUnblocked(): void;
  // Permanents:
  /** Put a card into play as a permanent (seat-level, or attached). */
  putPermanentInPlay(args: {
    card: CardInstance;
    seat: SeatId;
    attachTo: MinionId | null;
    statics: PermanentStatics;
    tags: string[];
    /** "Put this card in play with N counters" (counter cards). */
    counters?: number;
    /** Statics radiated onto other minions (Gangrel Revel). */
    aura?: PermanentAura;
    /** A card printing more than one aura clause (New Carthage). */
    auras?: PermanentAura[];
    /** Counters here may pay another card cost (Ravnos Carnival). */
    costSource?: PermanentCostSource;
    /** "Instead of X as normal, burn a counter from this card". */
    counterSink?: PermanentCounterSink;
    /** "The named minion does not unlock as normal" while this card is
     *  in play (Toreador Grand Ball). */
    preventsUnlock?: MinionId;
    /** "That minion's (non-bleed) actions cannot be blocked". */
    unblockable?: { minion: MinionId; exceptBleed?: boolean };
    /** The controlling Methuselah when it differs from the seat holding
     *  the card — a master on another Methuselah's minion (p. 16). */
    controller?: SeatId;
    /** Shadow Cast: the Methuselah the placing action was directed at. */
    againstSeat?: SeatId;
    /** Marked Path / Shadow Cast: the placing action's complete target set. */
    againstSeats?: SeatId[];
    /** A minion this card is ABOUT but not attached to (Slaughtering the
     *  Herd). docs/taking-actions-design.md §6 */
    linkedMinion?: MinionId;
    /** When `attachTo` names an uncontrolled vampire, the region's seat.
     *  The entry lives in that card's own `attached` array. */
    uncontrolledSeat?: SeatId;
    /** A retainer's life (Death Pact moving to the vampire who brought it). */
    life?: number;
  }): void;
  /** Ask one Methuselah a question as part of this card's resolution
   *  (docs/choice-frames-design.md). Optional questions get a decline. */
  /** Award one victory point — THE one place a point is given (p. 37:
   *  an oust, the last Methuselah standing; p. 38: a withdrawal; and any
   *  card). A card in play may take it instead (Life Boon), and the
   *  receipt is stamped for "has received a victory point since your last
   *  turn" (Lextalionis). docs/victory-points-design.md §2 */
  gainVictoryPoint(seat: SeatId): void;
  raiseChoice(args: {
    seat: SeatId;
    cardName: string;
    cardId: CardInstanceId;
    key: string;
    params?: Record<string, string>;
    optional?: boolean;
  }): void;
  /** Draw N cards from the library (extra cards, not replacements). */
  drawCards(seat: SeatId, count: number): void;
  /** Draw up to count extra cards, then ask a nonoptional card choice with
   *  `left` set to the number actually drawn. Suspends across draw redirects. */
  drawCardsThenChoice(args: {
    seat: SeatId;
    count: number;
    cardName: string;
    cardId: CardInstanceId;
    key: string;
    /** If supplied, the follow-up moves this many cards regardless of how
     * many draws succeeded. The default is the number actually drawn. */
    choiceCount?: number;
    choiceParams?: Record<string, string>;
  }): void;
  /** Pause the action's success-resolution tail until its choices finish. */
  suspendActionForChoices(): void;
  /** Play an option synthesized by an effect (Amulet of Temporal Perception)
   *  through the ordinary card-play path. The option was generated by the
   *  card's own handler with basic-level requirements supplied by the effect. */
  playCardOption(option: LegalOption): void;
  /** Move a private hand card to the library top without replacement. */
  moveHandCardToLibraryTop(seat: SeatId, cardId: CardInstanceId): void;
  /** "…and draw a new one" / "…draws back up to his or her hand size"
   *  (Deal with the Devil, Lupine Assault). docs/hand-churn-design.md §2 */
  drawUpToHandSize(seat: SeatId): void;
  /** Discard a card; No files replaced false skips the replacement draw (a
   *  "discard down" is not a play, p. 7). */
  discardFromHand(seat: SeatId, cardId: CardInstanceId, replace: boolean): void;
  /** "Do not replace these cards until after combat" (The Death of My
   *  Conscience): hold N replacement draws on the running combat frame. */
  deferDrawAfterCombat(seat: SeatId, count: number): void;
  /** "Shuffle this card into your library" (Aranthebes) — leaves play,
   *  back to its owner's library, which is shuffled. */
  shuffleIntoLibrary(cardId: CardInstanceId): void;
  /** Burn a permanent in play (Vessel eating a Blood Doll). */
  burnPermanent(cardId: CardInstanceId, unguarded?: boolean): void;
  /** "After the last training counter is burned, move this card to your
   *  ready region; it becomes a … vampire" (Web of Knives Recruit). The seat
   *  permanent leaves its place without going anywhere else and arrives as
   *  a ready, unlocked vampire carrying its own card. */
  seatCardBecomesVampire(
    seat: SeatId,
    cardId: CardInstanceId,
    token: {
      capacity: number;
      blood: number;
      clan: string;
      sect: "camarilla" | "anarch" | "sabbat" | "independent" | "laibon";
      disciplines: Record<string, "basic" | "superior">;
      bloodCursed?: boolean;
    },
  ): void;
  /** End any "Do not replace until" wait on the card in play and draw its
   *  replacement now if it was still owed (Black Hand Ritual). */
  endDelayedReplacement(cardId: CardInstanceId): void;
  /** "…can burn 1 blood during your next discard phase to unlock"
   *  (Fiendish Tongue) — recorded on the minion, since the card granting
   *  it is burnt at resolution. docs/last-buildable-design.md §1 */
  grantDiscardPhaseUnlock(minion: MinionId): void;
  /** "Equip this vampire with a melee weapon from your hand" / "employ an
   *  animal retainer from your hand" / "recruit or employ an ally or
   *  retainer from your hand" — bring a permanent card into play from
   *  hand, or from another zone. The incoming card is not played; the cost is paid NOW (there is no action to
   *  fail, §4), and it enters play on `minion` exactly as a successful
   *  equip/employ/recruit would have put it there.
   *  docs/play-from-hand-design.md */
  playCardFromHand(args: {
    cardId: CardInstanceId;
    seat: SeatId;
    minion: MinionId;
    /** The incoming card's chosen printed version, fixed here (p. 22). */
    mode: DisciplineLevel | null;
    /** Blood the bearer pays in place of pool (Contraband superior). */
    blood?: number;
    /** "…reduce its cost by 1 pool or 1 blood" (Children of Stone): taken
     *  off the cost the card actually prints — pool first, else blood. */
    reduceCost?: number;
    /** The enclosing effect is itself an equip/employ/recruit action. */
    asAction?: boolean;
    /** "…ignore requirements and cost" (Bauble): nothing is paid. The
     *  caller picks `mode` from `modesPlayableBy(bearer, true)`. */
    free?: boolean;
    /** Extra tags on the entry that enters play (Bauble's pair link). */
    extraTags?: string[];
    /** Which pile the card comes from — hand by default; the LIBRARY for
     *  a search (Magic of the Smith) and a card's out-of-play STORE for
     *  Fleshforge Chamber. docs/library-search-design.md §7 */
    from?: { zone: "hand" | "library" } | { zone: "ashHeap"; owner: SeatId } | { zone: "store"; holder: CardInstanceId };
  }): void;
  /** "You must shuffle it afterwards" (p. 14) — after every search,
   *  including one that found nothing. */
  shuffleLibrary(seat: SeatId): void;
  /** "…hand size is one card smaller until his or her next unlock phase"
   *  (Babalawo Alafin); the discard down happens at once (p. 7). */
  reduceHandSizeUntilUnlock(seat: SeatId, amount: number, cardName: string, cardId: CardInstanceId): void;
  /** "Move a card from your hand to the BOTTOM of your library" (Heart of
   *  Nizchetus) — not a discard: it never reaches the ash heap and draws
   *  no replacement. docs/cheap-tail-design.md §5 */
  buryInLibrary(seat: SeatId, cardId: CardInstanceId): void;
  /** "Draw 1 card from your crypt" — it goes to the UNCONTROLLED region
   *  (p. 3). docs/crypt-and-uncontrolled-design.md §1 */
  drawFromCrypt(seat: SeatId): void;
  /** "…otherwise, move it to the bottom of your crypt" (Family
   *  Gathering). */
  buryInCrypt(seat: SeatId, minion: MinionId): void;
  /** "Remove a crypt card in your uncontrolled region from the game"
   *  (Wider View) — the uncontrolled counterpart to
   *  removeMinionFromGame, which only knows about minions in PLAY. */
  removeUncontrolledFromGame(seat: SeatId, minion: MinionId): void;
  /** "You can use N transfers to …" (Wider View) — the influence phase's
   *  currency, spent by a card in play. §2 */
  spendTransfers(n: number): void;
  /** A burned weapon's committed or declared strike has no effect. */
  voidStrikeWith(cardId: CardInstanceId): void;
  /** Damage from a bystander's ability, dealt at normal strike resolution. */
  queueStrikeResolutionDamage(source: MinionId, target: MinionId, amount: number): void;
  /** "…(discarding and shuffling afterward)" (Inconnu Tutelage) — p. 7's
   *  discard-down, asked of the engine, which owns the question. */
  discardDownToHandSize(seat: SeatId, cardName: string, cardId: CardInstanceId, shuffleAfter?: boolean): void;
  /** "Move that vampire from your uncontrolled region to your ready region,
   *  with any counters he or she has" (Gather, Tomb of Rameses III) — the
   *  same move `inf:out` makes, pool tax and all.
   *  docs/uncontrolled-graduation-design.md §2 */
  moveUncontrolledToReady(seat: SeatId, minion: MinionId, duringInfluenceEnd?: boolean, skipEnteringChoice?: boolean): void;
  /** "Put X younger vampires from your uncontrolled region in play with 1
   *  blood from the blood bank each" (Chain of Command); they form a group
   *  that must bleed, then goes to the bottom of the crypt. */
  commandVampires(seat: SeatId, minions: MinionId[], group: string): void;
  /** "Choose a vampire in your uncontrolled region" (Gather, Tomb of
   *  Rameses III) — the card in play remembers which one. §2 */
  linkUncontrolled(cardId: CardInstanceId, minion: MinionId): void;
  /** An integer in [0, n) from the seeded RNG — "a card at random"
   *  (Constant Revolution, The Gate of Acheron). Principle 2 says all
   *  randomness flows through the one generator, and this is the
   *  card→engine boundary, so no card reads `state.rngState` itself.
   *  docs/unlock-tolls-design.md §2 */
  randomIndex(n: number): number;
  /** Move a card out of play onto a card in play: the top of the library
   *  when `cardId` is omitted, else that named card from the library or
   *  hand. docs/library-search-design.md §5 */
  storeCard(args: {
    holder: CardInstanceId;
    from: "library" | "hand" | "ashHeap";
    cardId?: CardInstanceId;
    faceUp: boolean;
    /** Whose pile, when that is not the holder's controller. */
    fromSeat?: SeatId;
    /** This minion pays the stored card's printed cost (Inscription). */
    payer?: MinionId;
  }): void;
  /** Draw the top library card with NO redirect check — for the redirect
   *  choice's own answer, which must not go back through the ordinary
   *  draw or it would re-raise itself forever.
   *  docs/library-search-design.md §6 */
  drawFromLibrary(seat: SeatId): void;
  /** "This round, this vampire gets 1 optional maneuver, only usable to
   *  get to close range" (Angel's Gift). */
  grantCloseManeuver(play: CardPlayFrame): void;
  grantPaidCloseManeuver(play: CardPlayFrame, bloodCost: number): void;
  addStrength(minion: MinionId, amount: number): void;
  conquerTheBeast(play: CardPlayFrame, counters: number, mandatoryPress: boolean): void;
  /** Burn a minion from play: attached cards burn with it (p. 11); if it
   *  was a combatant, the combat ends (p. 30). */
  burnMinion(minion: MinionId): void;
  /** The diablerie resolution as one indivisible unit (p. 34): all the
   *  victim's blood moves to the diablerist, the victim is burned, then a
   *  blood-hunt referendum is conducted (p. 35). */
  commitDiablerie(diablerist: MinionId, victim: MinionId): void;
  /** Burn life from a retainer; at 0 life the retainer is burned (p. 22). */
  retainerDamage(minion: MinionId, amount: number): void;
  /** Ghoul Retainer: its employer's weapons it may use now, and using one.
   *  docs/ghoul-retainer-design.md */
  retainerWeaponStrikes(minion: MinionId): { card: CardInstanceId; action: string; target?: string; label: string }[];
  retainerUseWeapon(minion: MinionId, card: CardInstanceId, action: string, target?: string): void;
  equipFromHand(seat: SeatId, cardId: CardInstanceId, bearer: MinionId): void;
  /** Antonio's ally search/put-in-play. */
  putAllyInPlayFrom(seat: SeatId, cardId: CardInstanceId, payer: MinionId, zone: "hand" | "library"): void;
  /** Unlock one minion the way the unlock phase does (sink, surcharge,
   *  disease) — for a choice answered after the sweep. */
  unlockAsNormal(minion: MinionId): void;
  burnRetainerLife(cardId: CardInstanceId, amount: number): void;
  /** "Remove a vampire from the game" (Golconda: Inner Peace) — p. 16
   *  names it as a fate distinct from burning, so a card keyed on
   *  `how: "burned"` does not fire. docs/cross-table-masters-design.md §3 */
  removeMinionFromGame(minion: MinionId): void;
  /** Consume the Dead's reaction: remove `target` (the burning minion, one
   *  of its retainers, or the burning retainer) from the game instead of
   *  burning it; the playing Nagaraja gains blood. docs/consume-the-dead-design.md */
  consumeTheDead(play: CardPlayFrame, target: string): void;
  /** The current action's actor plays no Discipline cards until it is
   *  complete. */
  barActorDisciplines(): void;
  /** Abandoning the Flesh: replace the pending burn with removal from the
   *  game and put the played card in play as a seat permanent. */
  abandonFleshInsteadOfBurn(play: CardPlayFrame): void;
  /** "Remove a card in <somebody's> ash heap from the game" — it leaves
   *  the state entirely (p. 16: it "cannot be retrieved or affected in
   *  any way"). docs/ash-heap-design.md §4 */
  removeFromAshHeap(seat: SeatId, cardId: CardInstanceId): void;
  /** "Search your library, hand, and/or ash heap for a \<card\> and PUT IT
   *  ON this vampire" — moved out of an out-of-play zone straight onto a
   *  minion. Not a play: no cost and no `CardPlayed`.
   *  docs/token-vampire-design.md §6 */
  attachFromZone(args: {
    seat: SeatId;
    cardId: CardInstanceId;
    zone: "library" | "hand" | "ashHeap";
    attachTo: MinionId;
  }): void;
  /** "Move a wraith or zombie ally from your ash heap to your ready region
   *  with life equal to its starting life" (Split the Veil) — the first
   *  effect that puts a MINION back into play. It is a MOVE, not a
   *  recruit, so the ally can act at once.
   *  docs/wraith-zombie-design.md §5 */
  returnAllyFromAshHeap(seat: SeatId, cardId: CardInstanceId): void;
  /** Khazar's Diary: a minion card from any ash heap arrives as a wraith
   *  ally (2 life, 0 strength, 1 bleed, +1 stealth). */
  raiseWraithFromAshHeap(from: SeatId, cardId: CardInstanceId, into: SeatId, sourceName: string): boolean;
  /** "Search your library (shuffle afterward) and/or ash heap for an ally …
   *  and put that card in play … with life equal to its starting life"
   *  (Summon History, 101897). Not recruited, so it may act this turn
   *  (LSJ 20100302-1). The ally is a minion of its own, not an attachment. */
  putAllyFromZone(args: { seat: SeatId; cardId: CardInstanceId; zone: "library" | "ashHeap" }): void;
  /** Absimiliard's Army: put the top library card in play as a nameless,
   *  textless, non-unique ghoul. This is not playing that card. */
  putNamelessGhoulFromLibrary(seat: SeatId): void;
  /** Move a card OUT of an ash heap and into a hand (Garibaldi-Meucci
   *  Museum's exchange). */
  takeFromAshHeap(seat: SeatId, cardId: CardInstanceId): void;
  /** Grasp the Ghostly: see VtesEngine.equipFromForeignAshHeap. */
  equipFromForeignAshHeap(args: { fromSeat: SeatId; cardId: CardInstanceId; seat: SeatId; bearer: MinionId; pathos: number }): boolean;
  /** Compel the Spirit: move an ally/retainer burned from play out of the
   *  ash heap to the hand or the ready region (retainer onto `bearer`).
   *  Returns false when nothing moved. */
  retrieveBurnedMinionCard(args: { seat: SeatId; cardId: CardInstanceId; to: "hand" | "ready"; bearer?: MinionId }): boolean;
  /** Daemonic Possession: move a burned minion out of ITS OWNER's ash heap
   *  (`from`) into `seat`'s ready region with 1 blood/life; `lock` for [nec]. */
  /** Descent into Darkness (docs/descent-into-darkness-design.md). */
  descendMinion(cardId: CardInstanceId, minionId: MinionId, unlock: boolean): void;
  descentGainBlood(cardId: CardInstanceId, amount: number): void;
  descentReturn(cardId: CardInstanceId): boolean;
  /** Epiphany: merge the acting vampire's advanced version from the crypt,
   *  uncontrolled region or ash heap onto it; shuffle the crypt. */
  epiphanyMerge(seat: SeatId, minion: MinionId): boolean;
  /** Gift of Experience: merge the opposite printing from the crypt onto a
   *  controlled vampire; shuffle the crypt. */
  advanceFromCrypt(seat: SeatId, minion: MinionId): boolean;
  takeBurnedMinion(args:{ seat: SeatId; from: SeatId; cardId: CardInstanceId; lock: boolean; blood?: number; anyBurnTime?: boolean }): boolean;
  ashVampireToUncontrolled(seat: SeatId, cardId: CardInstanceId): void;
  exchangeHandWithAshHeap(seat: SeatId, handCard: CardInstanceId, ashCard: CardInstanceId): void;
  /** Lock a permanent (lock-to-use abilities). */
  lockPermanent(cardId: CardInstanceId): void;
  /** "No other equipment can increase the bleed amount of this action." */
  forbidEquipmentBleed(): void;
  /** "Methuselahs can use a master phase action and … to burn this card"
   *  (Tension in the Ranks) — an ability that costs the master phase
   *  action a master card would otherwise have used (p. 10). */
  spendMasterAction(): void;
  /** Move an attached card onto another minion (Regent's diablerie
   *  clause), keeping its counters and state. */
  moveAttachment(cardId: CardInstanceId, to: MinionId, controller?: SeatId): void;
  /** Discard a card from a seat's hand and draw up (The Barrens).
   *  `replace` (default true) draws a replacement — a forced "discard
   *  down" is not a play, so it passes false (p. 7). */
  discardFromHand(seat: SeatId, cardId: CardInstanceId, replace?: boolean): void;
  /** "\<This vampire\> can burn N blood to unlock \<self | the acting
   *  ally\> after action resolution" (Paths in Two Worlds superior, Gifts
   *  From Hereafter superior). Registered on the action frame now, offered
   *  as an optional question the moment the action resolves.
   *  docs/wraith-zombie-design.md §4 */
  addAfterResolutionUnlock(entry: {
    payer: MinionId;
    target: MinionId;
    blood: number;
    ifSuccessful?: boolean;
    cardName: string;
    cardId: CardInstanceId;
  }): void;
  /** The Art of Memory: registered on the action frame, offered once the
   *  action has resolved. docs/art-of-memory-design.md */
  addAfterResolutionRetrieve(entry: {
    minion: MinionId;
    seat: SeatId;
    ifSuccessful?: boolean;
    cardName: string;
    cardId: CardInstanceId;
  }): void;
  /** "Lock when an anarch announces a hunting action. If that action is
   *  successful, the anarch gains an additional blood" (Hospital Food) — the
   *  announcement-time sibling of the after-resolution payout, and the reason
   *  the two hunt locations are one wave: same blood, different moment of
   *  commitment. docs/hunt-payouts-design.md §2 */
  addHuntBonusBlood(minion: MinionId, amount: number): void;
  /** Adds to the action's own hunt modifier (negative for "-1 hunt"). */
  addHuntModifier(amount: number): void;
  /** "Cancel that blood hunt" (Absolution of the Diabolist) — called from the
   *  after-resolution impulse of a passed blood hunt, the one moment a vampire
   *  is "about to be burned" by one. docs/blood-hunt-answers-design.md §2 */
  cancelBloodHunt(): void;
  /** "No blood hunt may be called" (Rebirth), answered in the successful
   *  diablerie-action window before the referendum exists. */
  suppressDiablerieBloodHunt(): void;
  /** "+2 hand size until the end of the turn" (Dreams of the Sphinx),
   *  "this combat, you get +1 hand size" (Rage of Apedemak). The grant is
   *  recorded on the turn or combat frame whose lifetime it shares, so the
   *  frame going away IS the expiry; the seat draws up now (p. 7) and
   *  discards down when it lapses.
   *  docs/temporary-hand-size-design.md */
  addHandSizeBonus(args: {
    seat: SeatId;
    amount: number;
    scope: "turn" | "combat" | "action";
    cardName: string;
    cardId: CardInstanceId;
    /** "…until your next DISCARD PHASE" (Fotini) — lifts as that phase
     *  opens, earlier than the frame that holds it. */
    until?: "discardPhase";
  }): void;
  discardOnSuccess(args: { seat: SeatId; count: number; cardName: string; cardId: CardInstanceId }): void;
  /** Destilaria: a hand-size bonus that starts with the combat this action's
   *  block produces (recorded on the action frame). */
  addActionCombatHandBonus(args: { seat: SeatId; amount: number; cardName: string; cardId: CardInstanceId; onlyIfBlocked?: boolean }): void;
  /** Gift of Bellona [VAL]: the blocked equip card goes on the acting minion
   *  (cost paid as normal) instead of to the ash heap. */
  equipBlockedWeapon(): void;
  /** Iara: if the current action is blocked, this minion fights the blocker. */
  setBlockRedirect(minion: MinionId): void;
  /** Bar Último Trago: the combat this block produces bars equipment and
   *  damages both combatants in round one. */
  setBarCombat(damage: number): void;
  /** "That minion's initial strike this round gets FIRST STRIKE"
   *  (Haymaker) — a round-scoped grant, cleared with the round's other
   *  riders. docs/first-strike-design.md §1 */
  /** "Cancel the block and combat" — a combat that never happened.
   *  docs/no-combat-design.md §1 */
  cancelCombat(outcome: "continueAction" | "actionBlocked"): void;
  /** "No vampires of that clan may block the acting vampire for the
   *  remainder of the turn" (Clan Loyalty). docs/no-combat-design.md §2 */
  barClanFromBlocking(acting: MinionId, clan: string): void;
  /** "Put this card into play; it represents an ally" (Blood Brother
   *  Ambush) — returns the new minion's id. docs/no-combat-design.md §3 */
  putAllyFromCardInPlay(play: CardPlayFrame, mode: DisciplineLevel | null): MinionId | null;
  grantFirstStrike(side: "acting" | "opposing"): void;
  /** "If another round occurs, this minion gets first strike that round"
   *  (Forearm Block). docs/first-strike-cards-design.md §2 */
  grantFirstStrikeNextRound(play: CardPlayFrame): void;
  /** "Prevent N damage from the opposing minion's next HAND strike this
   *  round" (Forearm Block). docs/first-strike-cards-design.md §2 */
  armHandStrikePrevention(play: CardPlayFrame, amount: number): void;
  /** "This minion's initial strike this round will be strike: hand strike
   *  at +N damage" (Haymaker). docs/first-strike-cards-design.md §3 */
  forceHandStrike(play: CardPlayFrame, bonus: number): void;
  /** "If either minion inflicts more damage than the other this round,
   *  that minion gets an optional press" (Haymaker).
   *  docs/first-strike-cards-design.md §3 */
  armBiggerHitterPress(): void;
  /** Weapon maneuver: maneuvers AND commits the weapon's strike for the
   *  round; one weapon maneuver per combat (.44 ruling p. 47). */
  useWeaponManeuver(minion: MinionId, cardId: CardInstanceId): void;
  /** Choose a weapon's strike for the round. `damage: null` = strength +
   *  `handBonus` (melee); a number = fixed (gun). */
  chooseWeaponStrike(
    minion: MinionId,
    cardId: CardInstanceId,
    strike: {
      doubleMend?: boolean;
      torporVictim?: boolean;
      drain?: boolean;
      firstStrike?: boolean;
      burnEquipment?: CardInstanceId;
      parry?: number;
      pressOnUndodged?: boolean;
      unpreventable?: boolean;
      moveToVictim?: boolean;
      name: string;
      damage: number | null;
      ranged: boolean;
      handBonus?: number;
      aggravated?: boolean;
      /** "For each damage inflicted by this strike (even if prevented),
       *  burn 1 counter from this card" (Weighted Walking Stick). */
      depletes?: boolean;
      /** "Burn after use" (Grenade) — at strike RESOLUTION, not choice. */
      burnAfterUse?: boolean;
      aggravatedVsClans?: string[];
      noUnlockOnDamage?: boolean;
      flash?: boolean;
      /** "End combat as a strike" (Smoke Grenade). */
      combatEnds?: boolean;
      handStrike?: boolean;
      perCounterDamage?: boolean;
      burnVictimLife?: number;
      /** A strike granted by a card that needs Potence: it counts as a
       *  Potence strike for "all damaging strikes that require Potence"
       *  (Heroic Might, LSJ 20081120-2). */
      potenceStrike?: boolean;
      /** "…the bearer takes N damage" when used at close range (Grenade). */
      selfDamageAtCloseRange?: { amount: number; aggravated?: boolean };
      /** "…the bearer takes N damage during strike resolution when
       *  striking with this gun, but only once each combat" (Zip Gun) —
       *  the same damage, at any range, latched per combat. */
      selfDamageOnStrike?: { amount: number; aggravated?: boolean; oncePerCombat?: boolean };
    },
  ): void;
}

export interface CardStrikeParams {
  sunSweep?: boolean;
  sharedDamage?: { amount: number; striker: boolean };
  /** "…and N R damage on all retainers on the opposing minion" (Hálito Negro). */
  retainerDamage?: number;
  burnDiscipline?: boolean;
  /** A dodge that is also a hand strike. */
  alsoHand?: boolean;
  noPreventEquipment?: boolean;
  nullifyFoeWeapons?: boolean;
  incapacitateTags?: string[];
  foeCannotStrikeAfter?: boolean;
  ifDodged?: { selfDamage: number; foePress: number };
  /** Riders that fire when this strike's damage lands (Cobra Fangs). */
  extraNormalDamage?: number;
  onDamage?: { burnAlly: boolean; torporVampire?: boolean };
  burnVictimAlly?: boolean;
  endsCombatUnlessDodged?: boolean;
  endsCombatAfterStrike?: boolean;
  handBonus?: number;
  /** This is still a hand strike even though a combat card declared it. */
  handStrike?: boolean;
  /** "Strike: put this card on the opposing minion with N counters". */
  attachToVictim?: {
    /** Chave de Braço: judged at the end of the round. */
    atRoundEnd?: boolean;
    onePerBearer?: boolean;
    burnIfTags?: string[];
    counters?: number;
    counterSink?: PermanentCounterSink;
    /** Statics the attached card grants its unwilling bearer. */
    statics?: PermanentStatics;
    /** "During their unlock phase, the attached minion burns 1 blood or
     *  life" (Sculpt the Flesh superior). */
    bearerUnlockBurn?: number;
    tags?: string[];
  };
  /** "Ranged strike: put this card on THIS minion; it becomes a weapon
   *  equipment" (Molotov Cocktail) — `attachToVictim` pointing the other
   *  way. docs/armed-mid-combat-design.md §2 */
  attachToSelf?: { statics?: PermanentStatics; tags?: string[] };
  /** "Strike: destroy equipment" / "Strike: steal weapon" — the card was
   *  chosen in the option id, so these carry its instance.
   *  docs/equipment-stripping-design.md §2 */
  burnEquipment?: CardInstanceId;
  burnRetainer?: CardInstanceId;
  stealEquipment?: CardInstanceId;
  /** "…This striking vampire ALSO takes N aggravated damage" (Burst of
   *  Sunlight) — what a weapon spells `selfDamageOnStrike`. Environmental
   *  (`source: null`), so no "damage from the opposing minion" prevention or
   *  reaction reads it. docs/aggravated-damage-design.md §4 */
  selfDamage?: { amount: number; aggravated?: boolean; closeRangeOnly?: boolean };
  /** Close-range non-damage incapacitation, optionally restricted by kind. */
  incapacitate?: boolean | "ally" | "vampire";
  preventOnlyBy?: string[];
  preventFoeStrike?: number;
  celerityEscape?: boolean;
  unlockFoe?: boolean;
  incapacitateNoUnlock?: boolean;
  neverAggravated?: boolean;
  combatEnds?: boolean;
  unlockSelf?: boolean;
  dodge?: boolean;
  /** Fixed damage (a card weapon-like strike, Body Flare). */
  damage?: number;
  ranged?: boolean;
  /** Set by the engine when Blood of the Cobra [QUI] converted the strike. */
  asRangedCopy?: boolean;
  aggravated?: boolean;
  /** If the opposing vampire would go to torpor, burn them instead. */
  burnInsteadOfTorpor?: boolean;
  /** "This strike's damage cannot be prevented." */
  unpreventable?: boolean;
  /** "Strike: steal N blood" (Theft of Vitae). */
  stealBlood?: number;
  /** "Steal 1 master: Discipline card from the opposing vampire". */
  stealDiscipline?: boolean;
  /** "Damage from this strike cannot be prevented by cards requiring
   *  Fortitude [for]" (Blood Fury, Soul Burn, Soulgrinder superior).
   *  docs/discipline-filtered-design.md §3 */
  noPreventBy?: string[];
  /** "This strike cannot be dodged" (Dust Up).
   *  docs/last-combat-design.md §1 */
  undodgeable?: boolean;
  /** Use this WEAPON instead of a hand strike, keeping the card's bonus
   *  (Anticipation: "hand strike OR use a melee weapon strike"). */
  useWeapon?: CardInstanceId;
  /** "Strike: … WITH FIRST STRIKE" (Quick Jab) — this strike resolves
   *  before a normal one (p. 33). docs/first-strike-design.md §1 */
  firstStrike?: boolean;
  /** "If more than N damage is inflicted with this strike, ignore the
   *  excess" (Quick Jab). */
  capDamage?: number;
}

/** Parameters an action-card handler passes back to the engine to
 *  announce the action its card describes. */
export interface CardActionParams {
  /** `hunt` is a HUNT ACTION CARD ("+1 stealth hunt action", Psychophagia):
   *  a hunt to every rule that asks, paying its own printed blood through
   *  `payHunt` rather than the basic hunt's 1. docs/hunt-success-design.md §1 */
  actionKind: "bleed" | "cardEffect" | "hunt";
  /** "Bleed with +N bleed" — folded into the bleed amount, not counted
   *  against the "(limited)" modifier rule (p. 20). */
  bleedBonus?: number;
  /** "+1 stealth action" — inherent stealth of the card's action. */
  inherentStealth?: number;
  /** "After resolution, this vampire takes N unpreventable damage even if
   *  the action is blocked" (Force of Will) — owed from announcement. */
  afterResolutionDamage?: { amount: number; aggravated: boolean };
  /** "If more than N pool is bled with this action, ignore the excess"
   *  (Bloodwork) — a cap on the action's final bleed amount. */
  bleedPoolCap?: number;
  /** Rush: the minion this action enters combat with. Directedness
   *  derives from its controller (rush design §2.1). */
  targetMinion?: MinionId;
  /** The card action is a diablerie (Cloak of Blood). */
  diablerie?: boolean;
  /** "During that combat" rider credits (rush design §2.4), widened for
   *  strength and the first-round combat-ends bar
   *  (docs/rush-outcome-design.md §5). */
  rushRiders?: {
    maneuver?: number;
    press?: number;
    strength?: number;
    noCombatEndsFirstRound?: boolean;
    /** "Set the range for the first round of that combat" (Charge of the
     *  Buffalo [spi]). */
    setRange?: "close" | "long";
    /** "This acting vampire's initial strike during that round is strike:
     *  hand strike at +N damage" (Charge of the Buffalo). */
    forcedHandStrike?: number;
    /** "May prevent up to X damage during that combat" (Coagulated Entity). */
    prevent?: number;
    /** "…an optional maneuver during the FIRST ROUND of that combat" (Dive Bomb). */
    firstRoundManeuver?: number;
    /** A press usable only to continue combat (Harass). */
    continuePress?: number;
  };
  /** "…a vampire with N or fewer blood or a locked minion" (Harass). */
  lockedOrMaxBlood?: number;
  /** "At the end of that combat, if <who is standing>, <payoff>" — a
   *  rider installed on the rush's own combat (docs/rush-outcome-design.md
   *  §2). Fixed at announcement like every other action detail (p. 25). */
  combatOutcome?: AfterCombatRider;
  /** Political action: marks the one-per-vampire-per-turn use (p. 24). */
  political?: boolean;
  /** "Ⓓ Steal 1 pool from another Methuselah" (Line Brawl) — an action
   *  card that targets a SEAT rather than a minion, chosen at
   *  announcement. Directed, so only that Methuselah may block (p. 25). */
  targetSeat?: SeatId;
  /** Every Methuselah targeted at announcement, including the acting seat
   *  when the printed action chooses them (Celestial Harmony superior,
   *  Vaticination). docs/directed-target-sets-design.md §2 */
  targetSeats?: SeatId[];
  /** "Ⓓ Burn a location" / "Ⓓ Steal a location" played from hand — an
   *  action card that targets a CARD IN PLAY, directed at its controller.
   *  docs/permanent-target-actions-design.md */
  targetPermanent?: CardInstanceId;
  /** All cards in play targeted by one announcement (Poison the Well of Life
   *  superior). Their controllers form the directed target set. */
  targetPermanents?: CardInstanceId[];
  /** No block attempt is legal (Arson aimed at the actor's own location). */
  noBlocks?: boolean;
  /** "Ⓓ Stun an unlocked vampire" (Mind Numb): this action names a minion
   *  for directedness but does NOT enter combat with it on success.
   *  docs/stun-design.md §6 */
  noCombat?: boolean;
  /** "The target vampire is considered the ACTING MINION during that
   *  combat" (Deep Song superior) — the rush's combat is pushed with the
   *  two sides swapped. Everything that asks "who is the acting minion of
   *  this combat" reads `cf.acting`, so a frame built the other way round
   *  IS the inverted combat. docs/last-buildable-design.md §3 */
  invertCombatRoles?: boolean;
  /** "Ⓓ Enter combat with AND LOCK a vampire" (Deep Song superior) — the
   *  lock happens on success, with the combat. */
  lockTarget?: boolean;
  /** "…with a LOCKED minion" — re-checked at resolution (Ambush). */
  requiresLockedTarget?: boolean;
  /** Big Game: unlock the acting minion at the end of the action if still ready. */
  unlockActorIfReady?: boolean;
  /** Coagulated Entity: the chosen same-circle Blood Brothers who each move
   *  1 blood to the acting vampire before the combat (else it is canceled). */
  circleTribute?: MinionId[];
  /** "Unlock a vampire" (Precognizant Mobility) — this action names a minion
   *  but prints NO Ⓓ, so naming another Methuselah's vampire must not make it
   *  directed at them (p. 25: the Ⓓ is what directs an action, not the
   *  target's controller). The sibling of `noCombat`: both say "I named this
   *  minion for a narrower reason than the rush shape assumes".
   *  docs/choosing-a-minion-design.md §5 */
  targetNotDirecting?: boolean;
}

export interface TrophyRules {
  tags: string[];
  statics(entry: PermanentInPlay, bearer: MinionState): PermanentStatics;
  costSource?: PermanentCostSource;
  allowed?(bearer: MinionState): boolean;
  /** Replace the move altogether (Trophy: Progeny); true when it did. */
  instead?(entry: PermanentInPlay, bearer: MinionState, ops: EngineOps): boolean;
  onAwarded?(entry: PermanentInPlay, bearer: MinionState, ops: EngineOps): void;
}

export interface CardHandler {
  /** A hand-choice card (`onDiablerieWindow`, `onHandTrigger`…) that is NOT
   *  an out-of-turn master, so the once-a-turn out-of-turn limit must not
   *  hide it (Blade Clot). */
  handChoiceIgnoresOutOfTurnLimit?: boolean;
  /** A card in HAND that answers a control change or the start of a combat
   *  (The Diamond Thunderbolt); returns the question's params, or null. */
  onHandTrigger?(card: CardInstance, seat: SeatId, ev: GameEvent, state: GameState): Record<string, string> | null;
  /** A card in hand that answers a diablerie, before the blood hunt
   *  (Subdued by the Blood). */
  onDiablerieWindow?(
    card: CardInstance,
    seat: SeatId,
    info: { diablerist: MinionId; victim: MinionId; diablerCap: number; victimCap: number },
    state: GameState,
  ): Record<string, string> | null;
  /** A card in hand that answers ANOTHER Methuselah's unlock phase
   *  (Regarhagan's Hold). */
  onRivalUnlock?(card: CardInstance, seat: SeatId, unlocking: SeatId, state: GameState): Record<string, string> | null;
  /** An out-of-turn master offered from hand when a ready titled vampire of
   *  another Methuselah is burned or sent to torpor (Leadership Vacuum). */
  onRivalTitledFall?(card: CardInstance, seat: SeatId, fallen: MinionState, state: GameState): Record<string, string> | null;
  /** A master Trophy: what it does once it is on a vampire (p. 41). */
  trophy?: TrophyRules;
  name: string;
  /** Cost burned from the playing minion. Non-action cards pay when
   *  played, win or lose; action cards pay at resolution, only on
   *  success (p. 27). */
  bloodCost: number;
  /** True for action cards: playing the card announces an action. */
  isActionCard?: boolean;
  /** Whether this particular play is restricted to the action announcement. */
  onlyAsActionAnnounced?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** This action card's mode has the acting minion gain blood on success
   *  ("would gain 1 or more blood" — Final Loosening [aus]). */
  actingGainsBlood?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** The card prints "HUNT action" (Psychophagia): it announces a hunt, so
   *  a vampire who must hunt may play it and Restricted Vitae's bar reaches
   *  it. docs/hunt-success-design.md §1 */
  huntAction?: boolean;
  /** Whether this mode prints an enhanced BLEED (`actionBleed`): such a
   *  card is a bleed action, so it can perform a mandatory bleed (Spirit
   *  Marionette loan, LSJ 20021121-2). */
  bleedActionMode?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** An ally whose own rush is compelled (Cry Wolf): offered first in the
   *  minion phase, before non-mandatory actions. */
  mandatoryRush?: boolean;
  /** A successful action calls a blood hunt before after-resolution effects. */
  bloodHuntAfterSuccess?: boolean;
  /** Whether this mode is an ACTION TO ENTER COMBAT — what Enrage
   *  superior's toll exempts. Asked by the minion phase's toll gate, which
   *  has only the play option; the charge itself reads the announced
   *  action (docs/bearer-rush-grants-design.md §3). */
  entersCombat?(mode: DisciplineLevel | null): boolean;
  /** "Choose X minions" (Bloodlust): choices the PLAY makes before it is
   *  announced, because p. 25 fixes every detail there. The engine raises
   *  one picker per remaining pick with the card still in hand, folding
   *  each answer into `params.chosen`, and plays the card once none
   *  remain. Null when this play needs no picks.
   *  docs/bearer-rush-grants-design.md §5 */
  /** "Cost: X blood" paid as the card is played, not on success
   *  (Summon History). Bloodlust's X is the success-paid kind. */
  xBloodAtPlay?: boolean;
  prePlayPicks?(
    option: Extract<LegalOption, { kind: "playCard" }>,
    state: GameState,
  ): { remaining: number; candidates: MinionId[]; optional?: boolean } | null;
  /** "If the action to equip with / recruit THIS CARD is successful, unlock
   *  the acting minion at the end of the turn" (Baseball Bat, Repo Man) /
   *  "…during the next discard phase" (Powder of Rigidity). Read where the
   *  equip or recruit succeeds. docs/equip-unlocks-design.md §2 */
  successUnlocksActor?: "endOfTurn" | "discardPhase";
  /** "Do not replace until …" — defer the replacement draw (p. 7 default
   *  is immediate replacement). */
  /** `"afterResolve"` is "do not replace this card until AFTER you discard
   *  your hand" (Deal with the Devil): the replacement is drawn once the
   *  card's own resolution is done, so it is not drawn into the hand the card
   *  is about to throw away. docs/hand-churn-design.md §2 */
  delayedReplace?:
    | "unlock"
    /** "…until after the CURRENT turn" (Sonar). */
    | "turn"
    | "afterAction"
    | "afterCombat"
    | "discard"
    | "whileInPlay"
    | "afterResolve";
  /** "Do not replace until a vampire commits diablerie" and its siblings —
   *  the CONDITION form, which waits for an event rather than a phase.
   *  docs/gehenna-taxes-design.md §1 */
  delayedReplaceUntil?: DelayedDrawCondition;
  /** The burn option icon (p. 17): true when `seat` controls NO minion
   *  who meets this card's requirements or is a legal target for it, so
   *  the card may be discarded and replaced in any unlock phase.
   *  docs/burn-option-design.md */
  burnOptionDiscardable?(state: GameState, seat: SeatId): boolean;
  /** Does the chosen mode require a Discipline AT THE SUPERIOR LEVEL?
   *  ("Cards requiring 1 or more Disciplines at the superior level cost +1
   *  blood", The Slow Withering.) The sibling of `requiresDisciplines`,
   *  which answers WHICH but not at what level. */
  requiresSuperiorDiscipline?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** Master cards: played by the Methuselah for a master phase action. */
  isMasterCard?: boolean;
  /** An EVENT card: put into play with a discard phase action, once each
   *  game (p. 37). docs/events-design.md §1 */
  isEventCard?: boolean;
  /** "Remove this card from the game when it is played" (The Art of Memory). */
  removeFromGameWhenPlayed?: boolean;
  /** This card CHANGES THE TARGET OF A BLEED in this mode (Deflection and
   *  its family) — what Narrow Minds taxes (minion cards only), Two Wrongs
   *  shields against and Contingency Planning cancels. Per MODE, because
   *  Murmur of the False Will's modifier half does not.
   *  docs/events-design.md §3, docs/bleed-redirects-design.md §1 */
  redirectsBleed?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** This mode grants intercept (a modifier, a grant, a burn-for-intercept
   *  grant) — what Din of the Damned's surcharge on reaction cards reads. */
  grantsIntercept?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** This card is played "when the action/bleed WOULD BE SUCCESSFUL" in this
   *  mode (Spying Mission superior) — the one kind of card still playable
   *  on a bleed after a Major Boon is played or burned on it
   *  [LSJ 20090205]. Per MODE, for the reason `redirectsBleed` is.
   *  docs/boons-design.md §3 */
  playableWhenActionWouldSucceed?(mode: DisciplineLevel | null): boolean;
  /** Spying Mission superior: playing this mode closes ordinary modifiers
   *  and reactions until action resolution, even if it is cancelled as
   *  played [LSJ 20050607 / LSJ 20050608]. Per MODE, like the timing query. */
  closesActionEffectsWhenPlayed?(mode: DisciplineLevel | null): boolean;
  /** In-play ability usable at the would-be-successful bleed timing. */
  abilityWhenActionWouldSucceed?: boolean;
  /** Trifles refund one master phase action per phase (p. 10). */
  isTrifle?: boolean;
  /** Out-of-turn masters: playable during another Methuselah's turn,
   *  consuming a master phase action from the next master phase (p. 8). */
  isOutOfTurnMaster?: boolean;
  /** Pool cost, burned by the Methuselah when the card is played (or at
   *  resolution for action/equipment cards). */
  poolCost?: number;
  /** A printed pool cost that depends on the payer's board (Glutton). */
  poolCostFor?(state: GameState, seat: SeatId): number;
  /** Combat cards: recorded per round/combat for the "only one X each
   *  round/combat" limit; the limit itself is enforced in options(). */
  isCombatCard?: boolean;
  /** Botched Move: this card, held in hand, reveals the top of the PLAYER's
   *  library "before drawing to replace" — the engine keeps the opposing
   *  replacement draw back until the as-played window closes. */
  revealsOpposingReplacement?: boolean;
  /** Cost grows by one per copy already played this combat. */
  costsPerCombatCopy?: boolean;
  /** The load an AMMO card puts into a gun, or undefined for every other
   *  card. Exposed because Magazine reaches the same window holding an
   *  ammo card that was never in a hand: without this, "use the effect of
   *  the ammo card" would mean re-deriving five cards' effects in a
   *  second place. docs/before-range-attachments-design.md §4 */
  ammoLoad?(mode: DisciplineLevel | null): AmmoLoad | undefined;
  /** "A vampire can play only one X each round/combat" (p. 32). */
  combatLimit?: "round" | "combat";
  /** This mode is a non-ranged strike requiring Quietus — what Blood of
   *  the Cobra [QUI] may play from hand. */
  cobraCopyable?(mode: DisciplineLevel | null): boolean;
  /** This mode is Blood of the Cobra's [QUI] "play a strike as ranged". */
  armsStrikeAsRanged?(mode: DisciplineLevel | null): boolean;
  /** The same limit scoped to ONE MODE ("only one at superior each
   *  combat", Terror Frenzy), so the card's other mode stays free. */
  modeCombatLimit?(mode: DisciplineLevel | null, variant?: string): "round" | "combat" | undefined;
  /** Printed type includes Reaction — set from `spec.cardType`, the
   *  counterpart of `isCombatCard`, so a cancel-as-played effect can name
   *  the type it cancels. docs/discipline-filtered-design.md §5 */
  isReactionCard?: boolean;
  /** What this weapon would inflict WITH A REGULAR STRIKE against a
   *  generic opponent [RTR 19980623] — the figure Concealed Weapon's
   *  "cannot inflict 4 or more damage / aggravated damage" is measured
   *  against, and the only question anyone asks a weapon card that is
   *  still in a HAND. Denormalized here rather than looked up in the
   *  spec, because the asker holds a `CardHandler` and nothing else, and
   *  a card can become a weapon without being an equipment card.
   *  docs/armed-mid-combat-design.md §4 */
  /**
   * The weapon's own STRIKE, for a card that says "or use a melee/ranged
   * weapon strike at +N damage". `damage: null` means strength-based, which is
   * what every melee weapon in the pool is; a gun carries a number.
   * docs/bigger-strikes-design.md §3
   */
  /** Damage inflicted with this weapon earns it a soul counter. */
  weaponSoulCounters?: boolean;
  weaponStrike?: {
    damage: number | null;
    handBonus: number;
    ranged: boolean;
    aggravated: boolean;
    /** No damage packet exists to receive a +N effect [RTR 19960221]. */
    nonDamaging?: boolean;
    burnAfterUse?: boolean;
    aggravatedVsClans?: string[];
    noUnlockOnDamage?: boolean;
    flash?: boolean;
    doubleMend?: boolean;
    torporVictim?: boolean;
    drain?: boolean;
    pressOnUndodged?: boolean;
    unpreventable?: boolean;
    moveToVictim?: boolean;
    combatEnds?: boolean;
    handStrike?: boolean;
    perCounterDamage?: boolean;
    selfDamageAtCloseRange?: { amount: number; aggravated?: boolean };
    selfDamageOnStrike?: { amount: number; aggravated?: boolean; oncePerCombat?: boolean };
  };
  /** "Each strike the bearer makes at close range must be with this
   *  weapon if possible." */
  weaponMustUseAtClose?: boolean;
  /** "…this weapon is burned and the bearer takes damage" when the foe
   *  damages the bearer at long range. */
  weaponBurnOnLongRangeDamage?: { amount: number; aggravated?: boolean };
  weaponProfile?: {
    /** Strength and other bonuses are NOT counted [LSJ 20020821]
     *  [LSJ 20020904], so a strength-based weapon is measured off the
     *  base 1 strength every minion has. A strike that ends combat
     *  inflicts nothing. */
    damage: number;
    /** PRINTED and unconditional only: Poker's aggravated damage against
     *  Kiasyd is conditional and does not count [LSJ 20020729]. */
    aggravated: boolean;
    /**
     * Does this weapon's strike REACH at long range (p. 30)?
     *
     * The thing a minion standing at long range most needs to know about
     * what it is holding. Without it the policy could only tell that a
     * bare hand strike does NOT reach, and preferred a gun by process of
     * elimination rather than because the gun works
     * (docs/ai-combat-range-design.md §5.1).
     */
    ranged: boolean;
    /** Does the weapon provide ANY ranged strike — its main one or an
     *  alternative (Kerrie)? "All weapons that provide ranged strikes are
     *  considered ranged weapons" [LSJ 20060825] (Anachronism). */
    providesRanged?: boolean;
  };
  /** Whether this mode's cancel bars the cancelled card's replay (Shape
   *  Mastery). */
  cancelBarsReplay?(mode: DisciplineLevel | null): boolean;
  /** Does this MODE restrict the opposing minion's CHOICE OF STRIKES?
   *  Answered centrally in `compileSpec` and stamped onto
   *  `CardPlayFrame.restrictsStrikeChoice` at push, so Groundfighting
   *  never reads another card's spec.
   *  docs/cancel-in-combat-design.md §3 */
  restrictsStrikeChoice?(
    mode: DisciplineLevel | null,
    variant?: string,
  ): "strikes" | "equipment" | null;
  /** Does this MODE declare a strike? Answered centrally in `compileSpec`
   *  from the mode's combat window, the same test `costTypes` uses to
   *  label a mode "strike". Stamped onto `CardPlayFrame.isStrike` at push
   *  so no card reads another card's spec.
   *  docs/vozhd-allies-design.md §5 */
  isStrikeCard?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** Does this MODE's strike target a card attached to the opposing minion
   *  rather than that minion (Canine Horde superior)? Lucian's surcharge
   *  exempts these [LSJ 20090528-2]. */
  strikeTargetsAttachedCard?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** Does this MODE grant additional strikes (an `additionalStrike` effect)?
   *  Used to offer the card in the post-first-pair grant window rather than
   *  in the initial choose-strike window (p. 32). */
  grantsAdditionalStrikes?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** Returns the additional-strike grant details for this MODE, if any.
   *  Used after the first strike pair resolves to grant additional strikes
   *  from cards played as strikes (V5 p. 32). */
  getAdditionalStrikeInfo?(mode: DisciplineLevel | null, variant?: string): { count: number; limited: boolean } | null;
  /** Printed keywords ("Grapple.", "Aim.") — neither a card type nor a
   *  Discipline. Answered centrally in `compileSpec` and stamped onto
   *  `CardPlayFrame.keywords` at push, so a card filtering on one never
   *  reads another card's spec. docs/weapon-riders-design.md §5 */
  providesManeuverOrPress?(mode: DisciplineLevel | null, variant?: string): boolean;
  cardKeywords?(): string[];
  /** Equipment: played as an equip action; attaches on success. */
  isEquipment?: boolean;
  /** An action CARD whose effect equips from hand (Anonymous Freight): "an
   *  action of the appropriate type for the chosen card" [TOM 19960130] —
   *  so it is an equip action for the cards that ask. */
  isEquipAction?: boolean;
  /** Variants of a MULTI-version action card that equip while its other
   *  versions do not (Children of Stone [tha]) — read with
   *  `isEquipActionCard`. */
  equipActionVariants?: string[];
  /** Additional action-kind card types contributed by an action card mode
   *  that recruits an ally or employs a retainer [TOM 19960130 / LSJ
   *  20091207] (e.g. Biothaumaturgic Experiment [tha] -> ["retainer"]).
   *  Separate from `costTypes` so the card itself is still priced as an
   *  action card. */
  extraActionTypes?(mode: DisciplineLevel | null, variant?: string): PlayCostCardType[];
  /** Equipment: the one-per-minion keys the equip action checks ("A minion
   *  can have only one vehicle"); the move from another minion checks the
   *  same ones. docs/equip-from-minion-design.md */
  equipExclusive?: { key?: string; also?: string; vehicle?: boolean };
  /** Equipment: extra stealth on an action that equips IT from another
   *  minion (Unlicensed Taxicab, LSJ 20060222). */
  extraEquipStealth?: number;
  /** Retainer: played as an employ retainer action (undirected, +1
   *  stealth, p. 22); attaches to the acting minion with life on success. */
  isRetainer?: boolean;
  /** Imbued Power: a minion card gained with +1 stealth; success attaches
   *  it and unlocks the Imbued. Distinct from equipment. */
  isPowerCard?: boolean;
  /** Ally: played as a recruit ally action (undirected, +1 stealth,
   *  p. 22); becomes a minion with life on success, cannot act this turn. */
  isAlly?: boolean;
  /** Political action card: success calls a referendum (p. 24, p. 27). */
  isPoliticalAction?: boolean;
  /**
   * Which way this card's referendum moves POOL — "burn", "gain", or
   * "other" for the many that move minions, cards or titles instead.
   *
   * Declared by the spec's referendum primitive and carried onto the
   * frame when the referendum is pushed, so an agent deciding how to vote
   * can tell a burn from a gift (docs/ai-referendum-view-design.md §5).
   * Absent for a bespoke handler with no referendum primitive, which
   * reads as "unknown" and must NOT be read as "other".
   */
  referendumEffect?: "burn" | "gain" | "other";
  /** Which terms key names the seats that lose pool and which names those
   *  that gain it. Absent where the terms name no seats — most
   *  pool-moving referendums charge the table from the BOARD instead. */
  referendumSeats?: {
    losers?: { key: string; each?: number };
    gainers?: { key: string; each?: number };
  };
  /** Which combatant this frenzy mode is used ON: true when its effects
   *  reach across at the other combatant (Terror Frenzy), false for a
   *  self-buff (Rage of Apedemak). Derived from the mode's own effects by
   *  `frenzyTargetSide`, so a new frenzy card classifies itself, and
   *  denormalized onto `CardPlayFrame.frenzyOnOpponent` at push time so a
   *  cancel effect never reads another card's spec.
   *  docs/round-recurring-combat-design.md §6 */
  frenzyTargetsOpponent?(mode: DisciplineLevel | null, variant?: string): boolean;
  /** "Their controller can burn N pool to CANCEL this card as it is
   *  played" (Golconda: Inner Peace; True Love's Face superior).
   *
   *  Answered at PUSH time and stamped onto `CardPlayFrame.payToCancel`,
   *  because who may pay depends on what this particular play targets —
   *  the option's own params. Returning null means nobody may.
   *  docs/cross-table-masters-design.md §2 */
  payToCancelFor?(
    state: GameState,
    seat: SeatId,
    params: Record<string, string>,
    mode: DisciplineLevel | null,
  ): NonNullable<CardPlayFrame["payToCancel"]> | null;
  /** This mode, played, is a card that CANCELS the card whose as-played
   *  window it is played in (p. 7 — the only other thing allowed there is a
   *  wake). Stamped on the frame as `cancels`; Dark Influences' shield reads
   *  it, and `cancelPendingCard` throws for a resolving card that cancels
   *  without declaring it. docs/out-of-turn-cancels-design.md §4 */
  cancelsAsPlayed?(mode: DisciplineLevel | null): boolean;
  /** "The next card played that would cancel another Methuselah's minion
   *  card as it is played is canceled … and this card is burned instead"
   *  (Dark Influences) — answered by the engine as that card is pushed. */
  cancelShield?: boolean;
  /** Frenzy keyword (p. 32) — a hook for cancel/immunity effects. */
  isFrenzy?: boolean;
  /** KRCG abbreviations of the Disciplines the given mode requires —
   *  the enabling query for every "cards requiring X" effect. Added
   *  centrally by `compileSpec`, so every spec-compiled card has it; the
   *  engine calls it once when it pushes the card's frame and caches the
   *  answer on `CardPlayFrame.requires`.
   *  docs/discipline-filtered-design.md §2 */
  requiresDisciplines?(mode: DisciplineLevel | null, variant?: string): string[];
  /** Every printed type this card counts as for a `PlayCostMod`, plus
   *  "strike" when the chosen mode sets a strike. Added centrally by
   *  `compileSpec` from `spec.cardType`, so no card author maintains it.
   *  docs/play-cost-design.md §2 */
  costTypes?(mode: DisciplineLevel | null, variant?: string): PlayCostCardType[];
  /** What playing this MODE would do, in families — the summary every
   *  `playCard` option carries (docs/richer-options-design.md §5). Added
   *  centrally by `compileSpec` from the mode's own effects, so no card
   *  author maintains it, and defaulted by `backfillCentralQueries` for a
   *  hand-rolled handler — which is the gap that left `costTypes`
   *  undefined on Blood Doll and .44 Magnum.
   *
   *  Per MODE, because the answer differs by mode: a handler-level lookup
   *  cannot answer a question whose answer differs by mode (the Wall of
   *  Filth bug, docs/combat-attachments-design.md §3). */
  playEffects?(mode: DisciplineLevel | null, variant?: string): PlayEffect[];
  /** What this mode does in a fight, by category (docs/value-search-bot-design.md §9). */
  combatRoles?(mode: DisciplineLevel | null, variant?: string): CombatRole[];
  /** Clans this card's "Requires a …" line names, if any — the clan
   *  sibling of `requiresDisciplines`, added centrally by `compileSpec`
   *  from `spec.requiresClan` for the same reason: a hand-rolled handler
   *  that answers `undefined` fails a filter silently (Secure Haven vs
   *  Blood Doll). Read by "after a successful action requiring Hecata or
   *  [obl]" (Cappadocian Crypt). docs/blood-locations-design.md §5 */
  requiresClans?(): string[];
  /** Could this ACTION card be taken by `probe`, the mortal-ally version of
   *  a vampire (The Grandest Trick)? docs/grandest-trick-design.md */
  openToAlly?(probe: MinionState, mode: DisciplineLevel | null, variant?: string): boolean;
  /** Requirement kinds the minion meets only by impersonation (Vidal). */
  impersonatedKinds?(m: MinionState): string[];
  /** Path requirement printed on the library card, if any. */
  requiresPaths?(): string[];
  /** Sects this card requires ("Requires an Anarch"). The sibling of
   *  requiresClans; a hand-rolled handler answering undefined would fail
   *  a filter silently, so backfillCentralQueries supplies a default. */
  requiresSects?(): string[];
  /** Sects the PRINTED requirement explicitly names ("Requires an
   *  Anarch", a required baron's sect) — unlike `requiresSects`, a
   *  negative requirement spelled as a positive list ("non-Camarilla")
   *  contributes nothing [ANK 20250320]. Read by Garibaldi-Meucci
   *  Museum's ash exchange and Powerbase: Los Angeles' discard rider. */
  requiresSectsExplicit?(): string[];
  /** Whether playing this card can MAKE a vampire Anarch (Anarch
   *  Secession's actorBecomesSect, Seattle Committee's lockToConvert,
   *  Chameleon's steal-becomes-Anarch) — the second half of
   *  Powerbase: Los Angeles' discard rider, which `requiresSects`
   *  cannot answer: Anarch Secession requires a NON-Anarch. Answered
   *  centrally by compileSpec; backfilled false for hand-rolled
   *  handlers. docs/granted-action-requirements-design.md §10 */
  makesAnarch?(): boolean;
  /** Title-granting political action (Malkavian/Toreador Justicar, Cardinal
   *  Benediction): its card is held aside until the referendum resolves —
   *  attached to the chosen vampire on a pass, burned on a fail. */
  isTitleGrant?: boolean;
  /** "Do not burn this card at action resolution — the referendum decides
   *  what becomes of it." True for title grants (attached on a pass) and
   *  for a political action that puts itself in play on a pass (War of
   *  Ages). This is what the two engine sites were really asking when
   *  they read `isTitleGrant`. docs/pool-drain-design.md §6 */
  holdsCardForReferendum?: boolean;
  /** The card prints "requires a titled vampire" — carried onto the
   *  handler so a referendum can be asked about its calling card. */
  requiresTitledCaller?: boolean;
  /** Seed per-seat bonus votes when the referendum is created, before
   *  polling ("each Malkavian gets +1 vote", p. 28). */
  referendumSetup?(frame: ReferendumFrame, state: GameState): void;
  /** The referendum was cancelled without resolving. Charming Lobby uses this
   *  to return its still-unplayed nested political action card to hand. */
  applyReferendumCanceled?(frame: ReferendumFrame, ops: EngineOps): void;
  /** Votes granted to this in-play card's controller while a particular
   * referendum is being polled. Re-evaluated so control and leaving play
   * are reflected without undoing votes already cast. */
  referendumControllerVotes?(entry: PermanentInPlay, frame: ReferendumFrame, state: GameState): number;
  /** Action card that, on success, attaches its own card to the acting
   *  vampire as a persistent static (Heart of the City, Preternatural
   *  Strength). Mode-aware (basic vs superior bonus), and **null for a
   *  mode that does not attach** — a card can carry the clause on one
   *  printed version only (Biothaumaturgic Experiment), and the other
   *  version must go to the ash heap like any other action card. */
  attachOnSuccess?(mode: DisciplineLevel | null, playParams?: Record<string, string>, actor?: MinionState | null): {
    statics: PermanentStatics;
    tags: string[];
    /** "Burn all other condemnation cards on this minion" — attached cards
     *  with this tag, other than this one, burn as it lands. */
    burnsOthersWithTag?: string;
    /** "…LOCKED" (Rutor's Hand). */
    locked?: boolean;
    /** "…and lock them" (Fantasy World): the bearer is locked as it lands. */
    lockBearer?: boolean;
    /** True when the card names its OWN bearer ("put this card on a
     *  minion you control"), so `params.target` is that bearer. False —
     *  the default — means "put this card on THIS vampire", and
     *  `params.target` belongs to some other clause of the same card
     *  (Tier of Souls' steal target).
     *  docs/action-attachments-design.md §9 */
    bearerFromTarget?: boolean;
    /** Founders of the Ebony Kingdom: the bearer (`params.target`) is a
     *  vampire in the acting Methuselah's UNCONTROLLED region. */
    bearerUncontrolled?: boolean;
    /** Blood moved from the blood bank to an uncontrolled bearer. */
    bloodToBearer?: number;
    /** Field Training: the bearer must still be a ready, non-titled vampire
     *  other than the actor when the card resolves; otherwise it fizzles. */
    bearerReadyUntitledOther?: boolean;
    /** Field Training: the bearer becomes Anarch (an actual sect change). */
    bearerBecomesAnarch?: boolean;
    /** "This Assamite is chosen for this contract" — the acting vampire
     *  is recorded on the entry as `chosen`. */
    chooseActor?: boolean;
    /** "…represents a wraith retainer with N life" (Death Pact). */
    life?: number;
    /** "…put N counters on this card" (Despiral). */
    counters?: number;
    /** "…to represent the unique Anarch title of Baron of Boston"
     *  (Fee Stake) — the title the bearer holds while the card is on
     *  them, and the CITY it contests on. docs/fee-stake-design.md §2 */
    grantsTitle?: VampireTitle;
    grantsTitleCity?: string;
  } | null;
  /**
   * Action card that, on success, puts its own card into play as a
   * seat-level permanent with N counters (Under Siege and the counter
   * actions), instead of being burned.
   *
   * NULL when the mode that was actually played does NOT do this. A card
   * may put itself in play on one mode and not the other (Revelations),
   * and the handler is registered if ANY mode does — so the answer has to
   * be per mode or the other mode silently leaves a permanent behind.
   */
  putsInPlayOnSuccess?(
    mode: DisciplineLevel | null,
    params?: Record<string, string>,
    /** The acting minion — only consulted by putInPlayOnSelf. */
    actor?: MinionId,
  ): {
    counters?: number;
    /** "Choose a vampire and put this card in play" (Distant Friend) — the
     *  vampire chosen at announcement, read from `params`. */
    chosenMinion?: MinionId;
    /** "Choose X minions and put this card in play" (Bloodlust). */
    chosenMinions?: MinionId[];
    /** The vampire the card is ABOUT while attached elsewhere. */
    linkedMinion?: MinionId;
    /** "Give this card to another Methuselah" (Cold Amber's Hold): the seat
     *  that holds and controls it from the moment it enters play. */
    toSeat?: SeatId;
    /** The minion this permanent attaches to (putInPlayOnSelf /
     *  putInPlayOnTarget). Seat-level putInPlayOnSuccess leaves null. */
    attachedTo?: MinionId;
    tags: string[];
    /** Statics the card grants while it sits there ("your prey plays with
     *  an open hand", Revelations superior). Hard-coded empty until
     *  2026-09-02, which was invisible while all ten users had none. */
    statics?: PermanentStatics;
    /** "Put this card in play, LOCKED" (Gather) — so its own ability
     *  cannot be used until it unlocks, which is the turn's delay the card
     *  is paying for. docs/uncontrolled-graduation-design.md §3 */
    locked?: boolean;
    /** "Put this card on a ready unlocked minion AND LOCK THEM" (Art's
     *  Traumatic Essence): the bearer is locked as the card arrives, and an
     *  already-locked bearer at resolution fizzles the action [ANK
     *  20210124]. */
    lockBearer?: boolean;
    /** "Put this card on a READY LOCKED younger vampire" (Blood of Sandman [THA]):
     *  a bearer unlocked by resolution fizzles the action [ANK 20210124, G00078]. */
    requireLockedBearer?: boolean;
    /** A seat-level action card's printed aura (Esprit de Corps: "Minions you
     *  control get +1 strength"), written on the entry as it arrives. */
    aura?: PermanentAura;
    /** "…you still control this card" (Draba): the player who played it is
     *  recorded as the entry's controller although the bearer is elsewhere. */
    youControl?: boolean;
    /** "Put this card on an equipment" (Blood Tempering): the equipment's card
     *  id; the engine finds its bearer when the action resolves, and the action
     *  fizzles if the equipment has left play. */
    onEquipment?: string;
    /** "Put this card on a location you control" (Consecration Rites): the
     *  location's card id; the action fizzles if it has left play or your
     *  control by resolution. */
    onLocation?: string;
    /** "Put this card on a location" (Ensconced): any Methuselah's — the
     *  control check at resolution is skipped. */
    onLocationAny?: boolean;
    /** "…and unlock this vampire" — the acting vampire unlocks as the card arrives. */
    unlockActor?: boolean;
  } | null;
  /** "Put this master card in play as a seat-level permanent" (Carthage
   *  Remembered, Form of Corruption, etc.) — instead of going to ash heap
   *  after resolution. Returns null when this master does NOT put itself
   *  in play. */
  putsInPlayMaster?(
    mode: DisciplineLevel | null,
    params?: Record<string, string>,
  ): {
    counters?: number;
    tags: string[];
    statics?: PermanentStatics;
    locked?: boolean;
  } | null;
  /** Referendum step 1: the caller's term choices (p. 27). Empty/absent
   *  means the referendum has no terms and goes straight to polling. */
  referendumTerms?(frame: ReferendumFrame, state: GameState): LegalOption[];
  /** LSJ 20100129 / ANK 20191228: a political action whose terms cannot be
   *  met cannot be played. Bespoke-terms cards answer for the calling
   *  vampire (Banishment's "younger" is measured from it). */
  referendumTermsPossible?(state: GameState, caller: MinionState): boolean;
  /** Riders that depend on the terms just chosen (Trumped-Up Charges). */
  referendumTermsChosen?(frame: ReferendumFrame, state: GameState): void;
  /** "Remove this card from the game" however it leaves (Reinforcements). */
  removedWhenBurned?: boolean;
  /** Requires a title that is not a Laibon one (Hiding in the Open). */
  requiresNonLaibonTitle?: boolean;
  /** Referendum step 3: apply the card's effects after the referendum
   *  passes. Failed referendums never call this. */
  applyReferendum?(frame: ReferendumFrame, ops: EngineOps): void;
  /**
   * The other half of step 3: apply the CALLING card's effects after its
   * referendum FAILED ("If this referendum fails, the acting vampire
   * burns 1 blood" — The Final Nights).
   *
   * `onReferendumLost` cannot serve: it iterates cards in play, and the
   * calling card has already gone to the ash heap. This is called on the
   * calling card's own handler, the mirror of `applyReferendum`, and only
   * for a referendum that RESOLVED — a cancelled one never reaches here,
   * which is what "if this referendum fails" means
   * (docs/abstain-gate-design.md).
   */
  applyReferendumFailed?(frame: ReferendumFrame, ops: EngineOps): void;
  /** Statics/tags this card carries while in play (denormalized onto the
   *  PermanentInPlay entry at entry time). */
  permanentStatics?: PermanentStatics;
  permanentTags?: string[];
  /**
   * "This Gangrel can play these cards AS IF FROM YOUR HAND" — this card
   * in play holds a store (`entry.stored`) whose cards are playable.
   *
   * Read by the engine's ONE hand-play enumerator and by `playCard`, so a
   * stored card is offered in every window its own handler would offer it
   * in and plays by exactly the ordinary rules. The pile is the only
   * difference, and the one consequence of it is that a card that was
   * never in hand is never REPLACED. docs/store-plays-design.md §2
   */
  /** "Only one \<name\> may be played in a game" (Lupine Assault, Reality
   *  Mirror and the wave-61 referendums) — the name to look for in the event
   *  log. Read by the engine's ONE hand-play enumerator, because the flag was
   *  honoured by the political-action compiler alone and a master carrying it
   *  could be played twice. docs/hand-churn-design.md §4 */
  oncePerGameName?: string;
  /** "Each Methuselah can play only one X in a game" (Porto de Santos): the
   *  same query, but only the playing seat's own plays count. */
  oncePerGamePerSeatName?: string;
  /** A card that names a minion to attempt the same action: which of the
   *  player's minions qualify, over and above "could take it". */
  repeatCandidate?(m: MinionState): boolean;
  /** This modifier replaces the current actor with its playing vampire.
   *  The central enumerator filters its candidates through the real action
   *  generator and the earlier-effect compatibility query.
   *  docs/action-takeover-design.md */
  takeoverAction?: boolean;
  /** Church of the Order of St. Blaise: can lock to add a counter. */
  addsLocationCounter?: boolean;
  storePlay?: {
    /** Massassi's Honor: only the minion a `ForcedRepeat` chose, and only
     *  for that action. docs/forced-repeat-design.md */
    repeat?: boolean;
    /** Only cards with this keyword ("aim"). */
    keyword?: string;
    /** "…it is then removed from the game." */
    removeFromGame?: boolean;
    /** "When that card is burned, remove it from the game instead"
     *  (Erciyes): a card stored here that is burned — when the holder
     *  leaves play [LSJ 20021128] — is removed from the game, not filed. */
    removeWhenBurned?: boolean;
    /** "You can move any aim card the bearer uses to this card." */
    catchesAim?: boolean;
    /** "THIS Gangrel can play these cards": the bearer and nobody else. */
    bearerOnly?: boolean;
    /** "TZIMISCE you control can play cards from this location." */
    clan?: string;
    /** "Burn this card if it has no cards on it" — checked as the store
     *  shrinks, and playing out of it is a way for it to shrink. */
    burnWhenEmpty?: boolean;
    /** Inscription: the bearer burns the holder to use the stored card's
     *  ability at the holder's level, free, ignoring its Blood Sorcery
     *  requirement. docs/inscription-design.md §3 */
    inscription?: boolean;
    /** Shadow Court Satyr: the holder uses a stored COMBAT card once each
     *  combat, "as a vampire" with one Discipline; the card stays on it.
     *  docs/shadow-court-satyr-design.md */
    asVampire?: boolean;
  };
  /** The card commits diablerie (Amaranth) — barred to an ally playing it
   *  "as a vampire" [RTR 19970630]. */
  commitsDiablerie?: boolean;
  /** Mode-aware entry payload for retainers/equipment whose printed
   *  versions differ (Raven Spy [ani]/[ANI] life) — the mode chosen at
   *  announcement fixes which version enters play (p. 22). Falls back to
   *  permanentStatics/permanentTags when absent. */
  /** "Unique." on the printed card — the game-wide keyword, as opposed to
   *  the own-copy check `seatControlsCopy` does. Read by "equip with a
   *  NON-UNIQUE equipment from your hand" (Contraband). */
  isUnique?: boolean;
  /** "…from your hand (requirements and cost apply as normal)": which
   *  printed versions of this card the given minion could bring into
   *  play, requirements included — empty when they could not. Answered
   *  centrally in `compileSpec`, for the same reason as `costTypes`: the
   *  card doing the asking has no reference to this card's spec.
   *  docs/play-from-hand-design.md §7 */
  modesPlayableBy?(minion: MinionState, ignoreRequirements?: boolean): Array<DisciplineLevel | null>;
  permanentEntry?(mode: DisciplineLevel | null): {
    statics: PermanentStatics;
    tags: string[];
    life?: number;
  };
  /** Ally stats entering play (mode-aware for the same reason), plus the
   *  self-attached entry carrying the ally's own card text (statics and
   *  abilities reuse the permanent machinery). */
  /** A choice made as this vampire enters play, before contesting. Return
   * true when entry has been suspended for the choice. */
  beforeVampireEnteredPlay?(seat: SeatId, minion: MinionId, duringInfluenceEnd: boolean, ops: EngineOps): boolean;
  /** The vampire has entered from uncontrolled; before state-based contesting. */
  onVampireEnteredFromUncontrolled?(seat: SeatId, minion: MinionId, duringInfluence: boolean, ops: EngineOps): void;
  /** This card is a VAMPIRE (a crypt card), not a library card. */
  isCryptCard?: boolean;
  /** What a crypt card's own text puts on its vampire, as a self-attached
   *  entry — the ally treatment (`allyEntry` below), which is what lets
   *  the whole `permanent` vocabulary reach crypt abilities without a
   *  second set of rules. A vampire with a bare sect/title line has no
   *  spec at all and gets no entry (docs/crypt-plan.md §2). */
  cryptEntry?(): { statics: PermanentStatics; tags: string[]; aura?: PermanentAura };
  /** "Only usable when an action is blocked. Combat does not occur…" and
   *  usable by a torpid actor (Blood Brother Ambush, ruling 7162): offered
   *  in the post-block window of a blocked leave-torpor action. */
  ambushesBlockedTorpor?: boolean;
  /** Played against a DECLARED strike, so offered in every strike-choice
   *  decision, forced strikes included (Rötschreck).
   *  docs/declared-strike-window-design.md §1 */
  readsDeclaredStrike?: boolean;
  allyEntry?(mode: DisciplineLevel | null): {
    life: number;
    strength: number;
    bleed: number;
    statics: PermanentStatics;
    tags: string[];
    /** "This ally can play cards requiring basic Animalism as a vampire"
     *  (p. 11) — the enumerators read `disciplinesOf`, never `m.kind`, so
     *  the whole rule is these levels on the ally's MinionState.
     *  docs/vozhd-allies-design.md §3 */
    disciplines?: Record<string, DisciplineLevel>;
    /** "…as a vampire with a capacity of N" — requirement checks only. */
    playsAsCapacity?: number;
    /** "This ally can perform actions the turn it is recruited" (Spectral
     *  Servitor) — the one exemption from p. 22 in the pool. */
    actsWhenRecruited?: boolean;
  };
  /** Whether this action card, as announced, is "an action to put
   *  vampires in play" (João Bilé) — fixed on the announcement. */
  putsVampireInPlay?(
    mode: DisciplineLevel | null,
    params: Record<string, string>,
    state: GameState,
  ): boolean;
  /** "Put this card in play. It becomes a 1-capacity (non-unique) vampire"
   *  (Waters of Duat, Childe of the Revolution). Returns what the token
   *  should be; the ACTING minion is passed because one of the two reads
   *  its clan ("…of the same clan as the acting vampire").
   *  docs/token-vampire-design.md §2 */
  becomesVampireOnSuccess?(
    mode: DisciplineLevel | null,
    actor: MinionState | null,
    af?: ActionFrame,
  ): {
    capacity: number;
    clan: string | null;
    sect: Sect | null;
    disciplines?: Record<string, "basic" | "superior">;
    cannotActThisTurn?: boolean;
    mustHuntThisTurn?: boolean;
    slaveOf?: string;
    crypt?: boolean;
    blood?: number;
    /** Dual Form enters play locked. */
    locked?: boolean;
    /** Dual Form: the acting vampire this token is paired with. */
    dualWith?: string;
    strength?: number;
    bleed?: number;
    nonUnique?: boolean;
    statics?: PermanentStatics;
    tags?: string[];
  } | null;
  /** Runs at successful action resolution before the token event. Used for
   *  printed costs such as burning a werewolf and moving blood (Abomination). */
  beforeVampireTokenEnteredPlay?(af: ActionFrame, ops: EngineOps): boolean;
  /** Any minion/permanent has entered play, after its entity is installed.
   *  Used by cards that react to other cards arriving (Alvusia). */
  onAnyEnterPlay?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { cardId: CardInstanceId },
    ops: EngineOps,
  ): void;
  /** A vampire has entered play, after its entity is installed. */
  onVampireEnteredPlay?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, vampire: MinionState, ops: EngineOps): void;
  /** A vampire's sect changed; previous is captured before mutation. */
  onVampireSectChanged?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, vampire: MinionState, previous: Sect | null, ops: EngineOps): void;
  /** Automatic consequence when counters on this in-play card change. */
  onCountersChanged?(entry: PermanentInPlay, ops: EngineOps): void;
  /** Automatic consequence of this card actually becoming locked in play. */
  onPermanentLocked?(entry: PermanentInPlay, ops: EngineOps): void;
  /** Automatic (non-optional) card text that runs during the controller's
   *  unlock phase ("If Double Deuce has 2 or fewer life…, he gains 1
   *  life") — no decision, so it is a hook, not an ability. */
  onControllerUnlock?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): void;
  /** Automatic card text during *any* Methuselah's unlock phase, fired for
   *  every in-play card with the unlocking seat (Constant Revolution /
   *  Smiling Jack: "during each other Methuselah's unlock phase, that
   *  Methuselah burns … per counter"). */
  onAnyUnlock?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    unlockingSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** Actual automatic effects the acting Methuselah may order with optional
   *  unlock abilities [LSJ 20110121]. Return nothing when the card's
   *  condition does not currently hold: pending effects are legal options,
   *  not speculative no-op buttons. The queue stores only the returned key
   *  and label plus the card id. docs/pool-drain-design.md §10 */
  automaticUnlockEffects?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    unlockingSeat: SeatId,
    state: GameState,
  ): Array<{ key: string; label: string }>;
  /** Resolve one descriptor previously returned by automaticUnlockEffects. */
  resolveAutomaticUnlockEffect?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    unlockingSeat: SeatId,
    key: string,
    ops: EngineOps,
  ): void;
  /** Automatic card text at the END of a Methuselah's unlock phase, after
   *  every optional unlock window has closed (Anarch Revolt [LSJ 20080106]). */
  onAnyUnlockEnd?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    unlockingSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** "After your prey is ousted, burn this card" (War of Ages, Augury of
   *  Doom). Fired for every card in play **before** the `Ousted` event:
   *  "your prey" is an adjacency relation and the oust rewrites it, so
   *  this is the only moment `preyOf(owner.seat)` still names the seat
   *  going out. docs/pool-drain-design.md §5 */
  /** A Methuselah who did not hold the Edge has just got it (Curse of
   *  Nitocris). */
  onEdgeGained?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, seat: SeatId, ops: EngineOps): void;
  /** The bearer of this card played a card, now pending in its as-played
   *  window: a question raised here is answered first. `requires` is what
   *  the played mode requires (Ira Rivers). */
  onBearerCardFrame?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, info: { requires: string[] }, ops: EngineOps): void;
  /** The bearer of this card played a card (Vicissitude Poisoning). */
  onBearerPlayedCard?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, info: { name: string; discipline?: string }, ops: EngineOps): void;
  /** A minion was burned, from the ready region or from torpor; read
   *  before it left (Virolax Facility, Path of Death and the Soul). */
  onMinionBurned?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, info: { minion: MinionId; controller: SeatId; capacity: number; vampire: boolean; unique?: boolean }, ops: EngineOps): void;
  onPermanentBurned?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { cardId: CardInstanceId; name: string; controller: SeatId; tags: string[]; isRetainer: boolean },
    ops: EngineOps,
  ): void;
  onSeatOusted?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    oustedSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** A Methuselah successfully WITHDREW (p. 38) — not an oust, so
   *  `onSeatOusted` does not fire and "after your prey is ousted" stays
   *  silent. Gambit Accepted is the reader: "if the controller of a Gambit
   *  in play withdraws, his or her predator gets a VP from the Gambit"
   *  [RTR 20040501]. Fired before the `Withdrew` event, while "your
   *  predator" still names a neighbour. docs/victory-points-design.md §3 */
  onSeatWithdrew?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    withdrawingSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** "At the end of the game, if you have not been ousted, …" (Gambit
   *  Accepted) — fired once for every card in play before `GameEnded`,
   *  however the game ends. docs/victory-points-design.md §3 */
  onGameEnd?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): void;
  /** "You gain any victory point gained by that Methuselah instead of
   *  them" (Life Boon). Asked by `gainVictoryPoint`, the one place a point
   *  is awarded, for every card in play; a card answering true has taken
   *  the point, and the award is made to its controller instead.
   *  `beingOusted` is the set of seats leaving in the oust that earned the
   *  point — "until you are BEING ousted". docs/victory-points-design.md §4 */
  claimsVictoryPoint?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    gainer: SeatId,
    beingOusted: readonly SeatId[],
    state: GameState,
  ): boolean;
  /** Automatic card text triggered by a successful bleed (Alamut: "after an
   *  Assamite you control successfully bleeds a Methuselah, put the pool
   *  lost on this card"). Fired for every in-play card after a bleed of 1+. */
  onBleedSuccess?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { actingMinion: MinionId; actingSeat: SeatId; target: SeatId; amount: number },
    ops: EngineOps,
  ): void;
  /** An action has just resolved, successfully or not (the archetypes —
   *  docs/archetypes-design.md §2). Fired at the `ActionResolved` emit,
   *  with the action frame still on the stack, so `ops.action()` still
   *  reads its `played` list — which is how Dabbler and Perfectionist see
   *  what was played during it. */
  /** `referendumControllerVotes` answers for every Methuselah, each once
   *  (Vox Senis). */
  referendumVotesForAll?: boolean;
  /** The minion bearing this card has just unlocked. */
  onBearerUnlocked?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, ops: EngineOps): void;
  /** A seat-level card was turned face down by a contest, or came back from
   *  one (High Museum of Art). */
  onContestChange?(entry: PermanentInPlay, seat: SeatId, change: "lost" | "regained", ops: EngineOps): void;
  onActionResolved?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: {
      actionId: ActionId;
      success: boolean;
      acting: MinionId;
      actingSeat: SeatId;
      /** What KIND of action just resolved — "bleed", "hunt", "cardEffect"…
       *  It was always on the frame and simply never passed on; Forward
       *  Momentum needs to tell a bleed from anything else without a second
       *  lookup (docs/path-cards-design.md §5). */
      actionKind: ActionKind;
    },
    ops: EngineOps,
  ): void;
  /** The action that PLAYED this card was blocked, so the card never
   *  entered play (Cry Wolf: "If the action to recruit this ally is
   *  blocked, the acting anarch goes to torpor"). Fired on the handler of
   *  the card being played, with the acting minion. */
  /** A minion of some seat lost pool — a payment or a burn, both of which
   *  are a `PoolBurned` (Conniver: "If your prey loses pool when it is
   *  neither your turn nor your prey's turn …"). */
  onPoolLost?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { seat: SeatId; amount: number },
    ops: EngineOps,
  ): void;
  /** Pool was gained by a Methuselah (The Realm of the Black Sun). */
  onPoolGained?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { seat: SeatId; amount: number },
    ops: EngineOps,
  ): void;
  /** "If this action is blocked, put it on the acting minion instead". */
  landsOnActorIfBlocked?: boolean;
  onActionBlockedAsPlayed?(
    info: { acting: MinionId; actingSeat: SeatId },
    ops: EngineOps,
  ): void;
  /** The bearer has just entered combat (Blithe Acceptance). */
  onCombatBegan?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): void;
  /** A combat has ended (Monster). The `CombatEnded` event carries only
   *  the round count, so the combatants come from the frame, read before
   *  it pops. */
  onCombatEnded?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: {
      acting: MinionId;
      opposing: MinionId;
      rounds: number;
      /** Strike NAMES whose resolution burned a combatant — "if the
       *  opposing vampire is burned during this weapon's strike
       *  resolution" (Sword of the Archangel).
       *  docs/weapon-riders-design.md §6 */
      burnedByStrike: string[];
      /** The minion whose successful ACTION started this combat — a rush
       *  (Bravo: "successfully performs an action to enter combat with
       *  another"). Null for a block's combat and for one a card queued.
       *  docs/archetypes-design.md §7 */
      rushBy: MinionId | null;
      /** Combatants that left the ready region DURING the combat, burned
       *  or sent straight to torpor (Sociopath). One still GOING to torpor
       *  is not here: it arrives after the combat, through `onCombatLeave`.
       *  `by` is the combatant whose strike did it, else null.
       *  docs/archetypes-design.md §7 */
      leftReady: { minion: MinionId; by: MinionId | null }[];
    },
    ops: EngineOps,
  ): void;
  /** A strike has RESOLVED — one per side whose strike resolved, fired
   *  before any damage (Creep Show: "when a minion opposing this vampire in
   *  combat dodges or ends combat as a strike"). A "combat ends" strike
   *  resolves before everything else, so on that branch only the combat-ends
   *  strikes are reported. Mid-resolution: automatic effects only, never a
   *  choice. docs/archetypes-design.md §7 */
  onStrikeResolved?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { striker: MinionId; opposing: MinionId; strike: Strike },
    ops: EngineOps,
  ): void;
  /** A block has been DECLARED — before the attempt resolves (Rebel's
   *  "before block resolution", so it fires whether the block succeeds or
   *  fails). */
  onBlockDeclared?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { actionId: ActionId; blocker: MinionId; acting: MinionId; actingSeat: SeatId },
    ops: EngineOps,
  ): void;
  /** A block SUCCEEDED: the acting minion's action is blocked (Curmudgeon:
   *  "If that minion is blocked this turn"). Fires right after the
   *  BlockSucceeded event; a choice raised here is answered before combat. */
  onBlockSucceeded?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { actionId: ActionId; blocker: MinionId; acting: MinionId; actingSeat: SeatId },
    ops: EngineOps,
  ): void;
  /** Automatic card text triggered by a successful hunt — the mirror of
   *  onBleedSuccess ("You can lock this card after an Anarch successfully
   *  hunts to add 1 blood to that Anarch", The Anarch Free Press). Fired
   *  from the hunt branch of action resolution, which a blocked hunt never
   *  reaches, so arriving here IS the success. */
  onHuntSuccess?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    /** `victim`: the minion a steal hunt takes its blood from — a hunt
     *  bonus comes from there too [RTR 20030519] [RTR 20180511]. */
    info: { actingMinion: MinionId; actingSeat: SeatId; victim?: MinionId },
    ops: EngineOps,
  ): void;
  /** A combatant left the ready region (torpor/burned) during combat (Dead
   *  Pool: "after a vampire in combat with a Lasombra you control leaves
   *  the ready region…"). `other` is the surviving combatant; `by` is the
   *  combatant whose strike sent it, or null (Sociopath). */
  onCombatLeave?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { leaver: MinionId; other: MinionId; by: MinionId | null },
    ops: EngineOps,
  ): void;
  /** This card's in-play abilities are offered to EVERY Methuselah, not
   *  just its controller ("during any unlock phase, any ready vampire
   *  can…" — Carver's Meat Packing). Off by default: an ability belongs
   *  to the card's controller, and `owner.seat` is always the controller,
   *  so a card that means "you" compares ctx.seat to it. */
  abilityAnySeat?: boolean;
  /** This card's in-play abilities are also offered during the AS-PLAYED
   *  period of another card. p. 7 allows only cancels and wakes there, so
   *  the default is off and only a card that IS a cancel opts in
   *  (Meditative Grove). docs/blood-locations-design.md §6 */
  abilityInAsPlayed?: boolean;
  /** Actions granted by this card in play ("can enter combat with a
   *  minion as a Ⓓ action") — enumerated in the minion phase for the
   *  entry's controller; announcing goes through
   *  ops.announceEntryAction. */
  actionOptions?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ctx: PlayContext,
  ): LegalOption[];
  useActionOption?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    choice: Extract<LegalOption, { kind: "useEntryAction" }>,
    ops: EngineOps,
  ): void;
  /** A question this card raised (docs/choice-frames-design.md): the
   *  options for the deciding seat, and what the answer does. The engine
   *  adds the decline option for an optional choice and pops the frame
   *  before applying, so `applyChoice` may raise a follow-up question. */
  /** "If you would draw a card from your library, you can draw one of
   *  those cards instead" — may THIS card in play supply a draw right
   *  now? Asked only of cards that already hold stored cards, so a card
   *  answering true costs its controller a decision on each draw; answer
   *  false while the card's own condition fails (Shilmulo Tarot: "while
   *  this Ravnos is ready"). docs/library-search-design.md §6 */
  canRedirectDraw?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    state: GameState,
  ): boolean;
  /** `registry` is a third argument rather than a module global for the
   *  `freshId` reason: anything shared across engines in one process is a
   *  latent bug the moment two games run at once (phase 5's batch AI, and
   *  undo, which is literally two engines). */
  choiceOptions?(
    frame: ChoiceFrame,
    state: GameState,
    registry: HandlerRegistry,
  ): LegalOption[];
  /** An answer the player may TYPE instead of picking one of
   *  `choiceOptions`; it reaches `applyChoice` with `params.text`. The
   *  listed options must be enough on their own: a bot never sees this.
   *  docs/monocle-question-design.md */
  choiceFreeText?(frame: ChoiceFrame, state: GameState): FreeTextPrompt | null;
  applyChoice?(
    frame: ChoiceFrame,
    choice: Extract<LegalOption, { kind: "answerChoice" }>,
    ops: EngineOps,
  ): void;
  /** A minion left the ready region — burned or sent to torpor
   *  (docs/granted-rush-design.md §6). Fired *before* the event, so the
   *  leaver is still in play and its controller readable; a card may act
   *  on the strength of "is about to leave" (Priority Contract) or after
   *  the fact (Frontal Assault). Narrower than `onCombatLeave`, which
   *  also needs the other combatant. */
  onLeaveReady?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { minion: MinionId; controller: SeatId; how: "burned" | "torpor" | "removed" },
    ops: EngineOps,
  ): void;
  /** A vampire GOING to torpor was kept out (Minor Boon), so it never
   *  left the ready region. `rushBy` is the `rushBy` of the combat it was
   *  going from, else null (Bravo). docs/archetypes-design.md §7.5 */
  onTorporPrevented?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { minion: MinionId; rushBy: MinionId | null },
    ops: EngineOps,
  ): void;
  /** "Each time the attached vampire announces an action, …"
   *  (Slaughtering the Herd) — fired for every card in play from the
   *  single `ActionAnnounced` chokepoint in `applyToFrames`, the same one
   *  `minionActionsThisPhase` and `stealthCharges` use.
   *  docs/taking-actions-design.md §6 */
  onActionAnnounced?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    /** `targetMinion` comes off the EVENT, not the frame: the frame is not
     *  pushed until after `ActionAnnounced` is emitted, so anything read
     *  here through `ops.action()` would be the PREVIOUS action's.
     *  docs/crypt-wave-7.md §1 */
    info: {
      minion: MinionId;
      seat: SeatId;
      target: SeatId | null;
      targetMinion: MinionId | null;
      /** Directedness is independent of having a minion target: an action
       *  targeting a minion with the same controller is undirected. */
      directed: boolean;
    },
    ops: EngineOps,
  ): void;
  /** Every Methuselah has passed on blocking and the action has moved to
   *  state C (p. 27 A.4) — the one moment an action is known to be going
   *  through while the block window is already shut. "The next time this
   *  vampire is about to successfully bleed the same Methuselah" (Spying
   *  Mission). Fired from the single A→C transition in `settle`.
   *  docs/last-equipment-modifiers-design.md §6 */
  onBlocksDeclined?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: {
      actionId: ActionId;
      acting: MinionId;
      actingSeat: SeatId;
      actionKind: ActionKind;
      target: SeatId | null;
    },
    ops: EngineOps,
  ): void;
  /** Derived-state repair checked by settle. Return true only when the hook
   *  changed something; false leaves the engine free to continue. Used by
   *  attachments whose text moves them whenever a better bearer exists. */
  onStateCheck?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): boolean;
  /** "…at the end of any Methuselah's turn" (Carrion Coffin) — asked of
   *  every card in play as a turn ends, before the end-of-turn expiries.
   *  Return true when it raised a choice: the engine then waits for the
   *  answer and calls it again (the card is asked once per turn). */
  onTurnEnding?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): boolean;
  /** "During your discard phase, your predator takes control of this
   *  card" (The Coven) — the third sibling of `onMasterPhase` and
   *  `onInfluencePhase`, fired for every card in play as a discard phase
   *  begins. docs/cross-table-masters-design.md §4 */
  onDiscardPhase?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** "…at the BEGINNING of his or her minion phase" (Faithful Servant) —
   *  the phase-hook family's missing opener. `onMinionPhaseEnd` existed
   *  and `onMasterPhase` / `onInfluencePhase` / `onDiscardPhase` all fire
   *  as their phase OPENS; the minion phase had only a closer.
   *  docs/retainer-upkeep-design.md §1 */
  onMinionPhase?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** "After each Methuselah's MINION PHASE ENDS, …" (Thirst) — the fourth
   *  sibling of `onMasterPhase` / `onInfluencePhase` / `onDiscardPhase`,
   *  and the only one that fires as a phase CLOSES rather than opens, so
   *  it can ask what happened during it.
   *  docs/gehenna-events-design.md §2 */
  onMinionPhaseEnd?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** "After any Methuselah plays a Gehenna card, …" (Servitor of Irad) —
   *  fired for every card in play as the Gehenna card is played, whoever
   *  played it. docs/hand-churn-design.md §5 */
  onGehennaPlayed?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): void;
  /** An ability printed on a card that works while the card is in its
   *  owner's ASH HEAP ("If Qufur is burned from play, you can move him from
   *  your ash heap to your uncontrolled region during your next influence
   *  phase"). Asked for every card in the deciding seat's ash heap, in every
   *  window; offers `useAbility` options whose `params.fromAshHeap` is "1"
   *  and whose `source` is the ash-heap card's id.
   *  docs/ash-heap-abilities-design.md */
  ashHeapOptions?(card: CardInstance, seat: SeatId, ctx: PlayContext): LegalOption[];
  /** Applies an option `ashHeapOptions` offered. `card` is still in `seat`'s
   *  ash heap. */
  useFromAshHeap?(card: CardInstance, seat: SeatId, choice: LegalOption, ops: EngineOps): void;
  /** "AT THE END OF your influence phase, …" (Tomb of Rameses III) — the
   *  fifth sibling, and the second that fires as a phase CLOSES.
   *  docs/uncontrolled-graduation-design.md §4 */
  onInfluencePhaseEnd?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** "For each blood counter you TRANSFER to the chosen vampire during your
   *  influence phase, …" (Tomb of Rameses III) — one transfer of one
   *  counter onto `minion`, already applied. §4 */
  onTransferToUncontrolled?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    minion: MinionId,
    ops: EngineOps,
  ): void;
  /** "Burn this card when this vampire leaves the uncontrolled region"
   *  (Tomb of Rameses III) — read by the engine wherever a vampire leaves
   *  that region, so the clause cannot be missed by one of the ways out. §5 */
  burnWhenLinkedUncontrolledLeaves?: boolean;
  /**
   * A referendum did NOT pass (Cedrick Calhoun). Fired from BOTH paths,
   * because "cancelled or fails" names two outcomes the engine
   * deliberately keeps apart (docs/abstain-gate-design.md): a cancelled
   * referendum never resolves and emits no `ReferendumResolved` at all,
   * while a failed one resolves normally with `passed: false`. `how` says
   * which happened; `callingMinion` is the vampire who called it, and is
   * null for a blood hunt.
   *
   * Fired AFTER the frame has left the stack, the `notifyCombatEnded`
   * rule: a hook fired before a frame's own `pop()` has any ChoiceFrame
   * it raises eaten by that pop. docs/crypt-wave-6.md §3
   */
  onReferendumLost?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: {
      callingMinion: MinionId | null;
      how: "cancelled" | "failed";
      /** Vampires that cast any votes against it (Traditionalist).
       *  docs/vampire-votes-design.md §4.7 */
      votedAgainst: MinionId[];
    },
    ops: EngineOps,
  ): void;
  /** A POLITICAL referendum has passed and its effects have been applied
   *  (Guru: "the blood is gained after the referendum effects are applied"
   *  [LSJ 20090115-2]). Not fired for a blood hunt, which no vampire calls.
   *  docs/archetypes-design.md §7 */
  onReferendumPassed?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { actionId: ActionId; callingMinion: MinionId | null; caller: SeatId; predatorAtCall?: Record<SeatId, SeatId> },
    ops: EngineOps,
  ): void;
  /** A master play has finished its as-played and resolution choices during its controller's master phase. */
  onMasterCardPlayed?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { seat: SeatId; cardId: CardInstanceId; name: string; canceled: boolean },
    ops: EngineOps,
  ): void;
  /** "During your influence phase, …" (Frontal Assault) — the influence
   *  phase mirror of `onMasterPhase`. */
  onInfluencePhase?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** A diablerie was committed, fired before the blood hunt referendum is
   *  pushed ("move this card to the diablerist (before the blood hunt is
   *  called)" — Regent). The victim is already burned, so `bearer` names
   *  the minion this card was on. */
  onDiablerie?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { diablerist: MinionId; victim: MinionId; bearer: MinionId | null },
    ops: EngineOps,
  ): void;
  /** The turn seat is about to unlock; fired before the sweep (Caiaphas Smith
   *  asks whether he was unlocked at the start of the turn). */
  onBeforeUnlockSweep?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, turnSeat: SeatId, ops: EngineOps): void;
  /** The turn seat's master phase is ending (Winchester Mansion). */
  onMasterPhaseEnd?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    playedMasterFromHand: boolean,
    ops: EngineOps,
  ): void;
  /** A retainer whose strike-resolution damage is a choice (Duma Rafiki).
   *  Return true to replace the printed damage. */
  /** The hook also runs at long range (a retainer that may use a ranged
   *  weapon there). */
  retainerHookAtLongRange?: boolean;
  onRetainerStrikeResolution?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, victim: MinionId, ops: EngineOps): boolean;
  /** What this version adds to the printed blood cost (Redcap Wilder). */
  /** A price change that depends on who plays it. */
  minionBloodDelta?(minion: MinionState | null, state?: GameState): number;
  modeBloodDelta?(mode: DisciplineLevel | null, variant?: string): number;
  /** The vampire opposing the bearer is about to go to torpor (Garrote).
   *  Return true after raising a choice that settles their fate. */
  onOpposingGoingTorpor?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, victim: MinionId, ops: EngineOps): boolean;
  /** The minion this card was on has been burned (Soul Gem of Etrius). */
  onBearerBurned?(entry: PermanentInPlay, info: { minion: MinionId; controller: SeatId; capacity: number; vampire: boolean }, ops: EngineOps): void;
  /** The bearer has just employed a retainer or recruited an ally outside
   *  an action of that card (Baba Yaga; Pack Alpha). */
  onBearerRecruitedOrEmployed?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, ops: EngineOps): void;
  /** The bearer has just rescued a vampire from torpor (Ritual Goblet). */
  onBearerRescued?(entry: PermanentInPlay, owner: { seat: SeatId; minion: MinionId | null }, ops: EngineOps): void;
  /** "During each Methuselah's master phase, that Methuselah …" (Brujah
   *  Debate) — fired for every card in play as a master phase begins,
   *  with the seat whose phase it is. */
  onMasterPhase?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    turnSeat: SeatId,
    ops: EngineOps,
  ): void;
  /** A card was discarded from a hand (Powerbase: Los Angeles watches for
   *  an Anarch-requiring card going to the ash heap). */
  onDiscard?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    info: { seat: SeatId; cardName: string },
    ops: EngineOps,
  ): void;
  /** The card is leaving play by being burned — its last chance to clean
   *  up what it put elsewhere ("after this card leaves play, burn all the
   *  hostage counters" — Carver's Meat Packing). */
  /** Card text that runs the moment this permanent arrives in play
   *  ("…and move the top 2 cards of your library onto it"). Fired from
   *  both entry paths — `putPermanentInPlay` and the
   *  equip/employ/recruit pipeline. docs/library-search-design.md §5 */
  onEnterPlay?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): void;
  /** "Each strike or damaging effect made by the opposing minion against this
   *  minion in combat inflicts N less damage" (Nephandus). Returns how much
   *  of an incoming damage packet this card takes off; 0 when it does not
   *  apply. Asked once, in `applyResolvedDamage`, before the damage lands. */
  /** Called as a new packet enters the damage queue, before every form of
   *  prevention. For effects that still apply even if damage is prevented. */
  onPendingDamage?(
    minion: MinionId,
    pd: PendingDamage,
    ops: EngineOps,
  ): void;
  incomingDamageReduction?(
    victim: MinionState,
    pd: PendingDamage,
    state: GameState,
    ops?: EngineOps,
  ): number;
  onLeavePlay?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ops: EngineOps,
  ): void;
  /** "…or its controller changes" (The Rack) — fired on the entry after
   *  control of it moves, with the seat that now controls it. */
  onControlChanged?(
    entry: PermanentInPlay,
    to: SeatId,
    ops: EngineOps,
  ): void;
  /** The effect of a successful granted action that is not a rush
   *  (docs/granted-actions-design.md §4.2). Called at action resolution,
   *  after costs, with the frame that carries `grantedEffect`. */
  resolveGrantedAction?(
    entry: PermanentInPlay,
    af: ActionFrame,
    ops: EngineOps,
  ): void;
  /** In-play activated/phase abilities: enumerate options for the entry's
   *  controller at this window; apply one. */
  abilityOptions?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    ctx: PlayContext,
  ): LegalOption[];
  useAbility?(
    entry: PermanentInPlay,
    owner: { seat: SeatId; minion: MinionId | null },
    choice: Extract<LegalOption, { kind: "useAbility" }>,
    ops: EngineOps,
  ): void;
  /** Enumerate legal plays for `seat` at this window. Pure. */
  options(card: CardInstance, ctx: PlayContext): LegalOption[];
  /** Effects on a combat card that remain available after it has left hand
   *  (Call the Wild Hunt's superior strike-resolution trigger). */
  combatTriggeredOptions?(ctx: PlayContext): LegalOption[];
  /** Apply the card's effect after its as-played window closes. For
   *  action cards this announces the action via ops.announceCardAction. */
  resolve(play: CardPlayFrame, ops: EngineOps): void;
  /** Action cards only: the card's own resolution effect, run when the
   *  action succeeds (after generic effects like the bleed itself). */
  resolveCardAction?(af: ActionFrame, ops: EngineOps): void;
  /** "Can be played by an unlocked older vampire to avoid a new combat
   *  queued after a preceding combat" (Obedience, LSJ 19991025). */
  hasEndActionBeforeCombatWithYoungerActor?(): boolean;
  /** "Burn this weapon if any damage from it is prevented" / "if all of it
   *  is prevented by cards requiring Fortitude". */
  weaponPreventionRule?: "any" | "allByFortitude";
  /** More than this much damage from the weapon in a combat sends the vampire
   *  to torpor, with the weapon (Wooden Stake). */
  weaponTorporAbove?: number;
  /** Discipline levels available for this effect, e.g. ["basic"] or
   *  ["basic", "superior"]. Used to build the pre-combat choice. */
  endActionBeforeCombatWithYoungerActorLevels?(): ("basic" | "superior")[];
}

export type HandlerRegistry = Record<string, CardHandler>;

/** Helper for handlers: stable, self-describing option ids. */
/** "Minion Card: any library card that is not a master, or event card"
 *  (p. 43) — asked of a play on the stack, off the frame's denormalized
 *  flags. docs/out-of-turn-cancels-design.md §2 */
export function isMinionCardPlay(cp: CardPlayFrame): boolean {
  return !cp.isMaster && cp.isEvent !== true;
}

/** "MINION cards that change the target of a bleed action" (Narrow Minds) —
 *  what a play-cost modifier filtering on `redirectsBleed` may charge. Two
 *  Wrongs redirects too, and is a master. docs/bleed-redirects-design.md §1 */
export function minionCardRedirects(
  handler: CardHandler,
  mode: DisciplineLevel | null,
  variant: string | undefined,
): boolean {
  if (handler.isMasterCard || handler.isEventCard) return false;
  return handler.redirectsBleed?.(mode, variant) === true;
}

/** A Gehenna card: the one spelling of the question, read where a Gehenna
 *  card is played (The Slow Withering, Servitor of Irad) and where it is
 *  stamped for a cancel (Emergency Preparations). */
export function isGehennaCard(handler: CardHandler): boolean {
  return (handler.permanentTags ?? []).includes("gehenna");
}

export function playOptionId(
  name: string,
  mode: string | null,
  ...params: string[]
): string {
  return ["play", name, mode ?? "-", ...params].join(":");
}
