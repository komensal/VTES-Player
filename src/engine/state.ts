/**
 * Core state for the headless VTES engine (phase 2 kernel).
 *
 * Everything in this file is plain JSON-serializable data — no classes, no
 * closures. The frame stack in GameState.frames IS the sequencing machine's
 * "program counter" (docs/impulse-design.md §2, §9.2). Events are the only
 * record of change; derived values (stealth, bleed, intercept) are never
 * stored — they are folds over the event log (§7).
 *
 * Phase 2 scope: full turn rotation (unlock/master/minion/influence/
 * discard), bleed and hunt, blocking A/B/C, hand-strike combat, library
 * drawing, ousting and victory points. Master cards, politics, influence
 * transfers/crypt, and the wider card pool arrive in later phases behind
 * the same shapes.
 */

export type SeatId = string;
export type MinionId = string;
export type CardInstanceId = string;
export type ActionId = string;

export type DisciplineLevel = "basic" | "superior";
export type Range = "close" | "long";
/** Strikes the engine offers as BUILT-IN options. "combatEnds" is
 *  granted by a rider rather than printed on a card (Night Terrors) —
 *  docs/blocker-riders-design.md §3. */
/** The built-in strike declarations. `hand` is always available;
 *  `combatEnds` and `burnEquipment` are GRANTED by a rider or a card and
 *  offered only while the frame says so. */
export type StrikeKind = "hand" | "combatEnds" | "burnEquipment" | "dodge" | "stealBlood" | "decline"
  | "rangedDamage" | "stealEquipment" | "corrupt";

/** A specified strike a card has granted, with whatever number it
 *  carries ("strike, ranged: steal 2 blood", Hunger of Marduk superior).
 *  docs/last-combat-design.md §3 */
/** One "burn for +1 intercept" grant on an action (`interceptBurnGrants`). */
export interface InterceptBurnGrant {
  minion: MinionId;
  /** Blood from the blocker, or pool from `payer`. */
  currency: "blood" | "pool";
  /** The Methuselah who pays a pool grant. */
  payer?: SeatId;
  /** "Once this action" — removed when used. */
  once: boolean;
  /** The card that granted it, for the event log. */
  source: string;
}

/** A filter on the minion across a combat from a vampire's own ability. */
export interface CombatFoe {
  kind?: MinionKind;
  clans?: string[];
  tag?: string;
  titled?: boolean;
  younger?: boolean;
  older?: boolean;
  maxCapacity?: number;
  sect?: Sect;
}

/** A credit a vampire's printed ability hands out as a combat begins
 *  ("gets 1 optional maneuver during the first round of combat"). */
export interface CombatGrant {
  /** `maneuverOrPress` is one credit usable as either, never both. */
  gain: "maneuver" | "press" | "continuePress" | "additionalStrike" | "maneuverOrPress";
  amount?: number;
  foe?: CombatFoe;
  /** The credit expires with the first round. */
  firstRoundOnly?: boolean;
  /** "If X blocks, they get …during the resulting combat". */
  onBlock?: boolean;
  /** "If /<name>/ is in your ready region". */
  readyNamed?: string;
  /** "An older vampire OPPOSING X gets …" — the other side receives it. */
  toFoe?: boolean;
}

export interface GrantedStrike {
  kind: StrikeKind;
  amount?: number;
  /** "…burn WEAPON" (Voracious Vermin): a burn-equipment strike may only
   *  name a weapon. Heroic Might's "burn equipment" leaves it unset. */
  weaponOnly?: boolean;
  /** "THIS ROUND, this vampire can strike…" — cleared at the round
   *  boundary, unlike a once-per-combat grant. */
  roundOnly?: boolean;
  /** Not spent when taken: "this round, this vampire can strike…" may be
   *  chosen again with an additional strike (Hunger of Marduk,
   *  [ANK 20220207]). Without it a granted strike is used up. */
  reusable?: boolean;
  /** A granted steal-equipment strike made with first strike. */
  firstStrike?: boolean;
  /** "…strike: combat ends **and unlock this vampire**" (Bond with the
   *  Mountain [vis]). A granted strike otherwise resolves exactly like the
   *  bare built-in one, so the few printed riders ride here beside the
   *  kind rather than as an extra card on the frame. */
  unlockSelf?: boolean;
  /** "Play a NON-RANGED strike requiring Quietus from your hand and use it
   *  as if it were ranged" (Blood of the Cobra [QUI]) — the granted strike
   *  is a COPY of a card from hand, resolved with `ranged: true`. The two
   *  halves are the printed clause, so they travel together. */
  copyFromHand?: { disciplines: string[]; ranged: boolean };
  /** "…and if the range is CLOSE, this vampire burns 1 blood to put this
   *  card on the opposing minion and lock them" (Serpent's Numbing Kiss
   *  [PRE][SER]) — the attach half of a "strike: combat ends" whose
   *  payload is conditional on the range at resolution. */
  attachOnClose?: {
    bloodCost: number;
    statics: PermanentStatics;
    lockVictim: boolean;
    /** "Burn this card during their unlock phase." */
    burnInVictimUnlock: boolean;
  };
}
export type ActionKind =
  | "bleed"
  | "hunt"
  | "leaveTorpor"
  | "diablerize"
  | "rescue"
  | "cardEffect";
export type TurnPhase = "unlock" | "master" | "minion" | "influence" | "discard";

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

/** Allies are minions other than vampires (p. 11); the few vampire-only
 *  rules (hunt, torpor, disciplines, influence) gate on this. */
export type MinionKind = "vampire" | "ally";

/** Vote-bearing titles (p. 28): primogen 1, prince/baron 2, justicar 3,
 *  Inner Circle 4. Which of these are UNIQUE, and so contestable, is
 *  `titleContestKey` in derived.ts (docs/contested-design.md §1). */
export type VampireTitle =
  | "primogen"
  | "prince"
  | "baron"
  | "justicar"
  | "innerCircle"
  // Sabbat titles (p. 28): bishop 1, archbishop 2, priscus 1, cardinal 3,
  // regent 4.
  | "bishop"
  | "archbishop"
  | "priscus"
  | "cardinal"
  | "regent"
  // Laibon titles: magaji is not unique; Akunanse Kholo is unique.
  | "magaji"
  | "imperator"
  | "akunanseKholo"
  | "guruhiKholo"
  | "ishtarriKholo"
  | "oseboKholo"
  // Rise of the Nephtali: a unique Independent title worth 4 votes.
  | "liaison"
  // Personal titles are not sect-bound or contestable. The number is the
  // title's votes, not a vote bonus; gaining another title replaces it.
  | "personal1"
  | "personal2"
  | "personal3";

/**
 * Titles "associated with a particular city" (p. 39–40) — the three the
 * rulebook says can be contested by another claim to the same city, and
 * the only three the V5 crypt prints as "\<title\> of \<city\>". Papillon
 * ("requires a ready vampire with a city title") is the card that needs
 * them; a test re-derives the list from the registry so it cannot rot.
 * docs/blood-locations-design.md §2
 */
export const CITY_TITLES: VampireTitle[] = ["prince", "baron", "archbishop"];

/**
 * The sect each title can only be held by (pp. 39–40): "Baron is a title
 * that can only be held by an Anarch", only Camarilla vampires hold
 * primogen, prince, justicar and Inner Circle, only Sabbat vampires the
 * five Sabbat titles. So a card that requires a title requires that sect
 * too [LSJ 20080603: Open War "requires an Anarch, for eg. Powerbase: Los
 * Angeles"]. Personal titles have no sect requirement and are omitted.
 * docs/granted-action-requirements-design.md §5
 */
export const TITLE_SECT: Partial<Record<VampireTitle, Sect>> = {
  primogen: "camarilla",
  prince: "camarilla",
  justicar: "camarilla",
  innerCircle: "camarilla",
  baron: "anarch",
  bishop: "sabbat",
  archbishop: "sabbat",
  priscus: "sabbat",
  cardinal: "sabbat",
  regent: "sabbat",
  // Laibon title (p. 42): magaji is held only by Laibon.
  magaji: "laibon",
  akunanseKholo: "laibon",
  guruhiKholo: "laibon",
  ishtarriKholo: "laibon",
  oseboKholo: "laibon",
  imperator: "camarilla",
  liaison: "independent",
};

/**
 * The clans the V5 crypt contains — DERIVED from the registry, not
 * guessed, the same treatment `CITY_TITLES` gets and for the same reason
 * (the "Assamite" filter that matched nothing).
 *
 * Consanguineous Boon is what needs the list, and the rulebook is
 * explicit about which list it is (p. 49): "You must choose an EXISTING
 * clan, **even if no vampires of the chosen clan are in play**." So this
 * is every clan in the pool, not every clan on the table.
 *
 * The list covers the vampire clans represented in the current crypt,
 * including bloodlines and antitribu, even when absent from the table.
 * The registry also stores imbued creeds in its `clan` field; these are
 * not vampire clans and must not become referendum choices. Hand-listed
 * so the kernel stays independent of card data; clan-vocabulary.test.ts
 * cross-checks the registry with explicit creed exclusions. This covers
 * the current pool, not necessarily every clan outside that pool.
 * docs/referendum-terms-design.md §1, docs/pool-widening-design.md §3
 */
export const CLANS: string[] = [
  "Abomination",
  "Ahrimane",
  "Akunanse",
  "Baali",
  "Banu Haqim",
  "Blood Brother",
  "Brujah",
  "Brujah antitribu",
  "Caitiff",
  "Daughter of Cacophony",
  "Gangrel",
  "Gangrel antitribu",
  "Gargoyle",
  "Giovanni",
  "Guruhi",
  "Harbinger of Skulls",
  "Hecata",
  "Ishtarri",
  "Kiasyd",
  "Lasombra",
  "Malkavian",
  "Malkavian antitribu",
  "Ministry",
  "Nagaraja",
  "Nosferatu",
  "Nosferatu antitribu",
  "Osebo",
  "Pander",
  "Ravnos",
  "Salubri",
  "Salubri antitribu",
  "Samedi",
  "Toreador",
  "Toreador antitribu",
  "Tremere",
  "Tremere antitribu",
  "True Brujah",
  "Tzimisce",
  "Ventrue",
  "Ventrue antitribu",
];

/** Printed lineage queried by Toreador's Bane. Antitribu are a named
 *  extension of the Toreador family for this card rule, even when the
 *  current supported crypt registry has no antitribu vampire entry. */
export function isToreadorOrAntitribuClan(clan: string | null | undefined): boolean {
  return clan === "Toreador" || clan === "Toreador antitribu";
}

/**
 * Every Discipline IN THE POOL, as the 3-letter codes a minion's
 * `disciplines` record is keyed by — what "any one Discipline" offers
 * (Vial of Elder Vitae), the p. 49 reading `CLANS` already takes.
 *
 * The same growth rule as `CLANS`, and the same trap in a new place: a
 * Discipline is a property of a VAMPIRE, but a library card carries a
 * discipline requirement. Registry fields also contain Flight, Maleficia,
 * Striga and Imbued virtues, none of which are vampire Disciplines; the
 * vocabulary test excludes those explicitly rather than offering them here.
 * docs/burn-the-equipment-design.md §3
 */
export const DISCIPLINES: string[] = [
  "abo",
  "ani",
  "aus",
  "cel",
  "chi",
  "dai",
  "dem",
  "dom",
  "for",
  "mel",
  "myt",
  "nec",
  "obf",
  "obe",
  "obl",
  "obt",
  "pot",
  "pre",
  "pro",
  "qui",
  "san",
  "ser",
  "spi",
  "tem",
  "tha",
  "thn",
  "val",
  "vic",
  "vis",
];

export const TITLE_VOTES: Record<VampireTitle, number> = {
  primogen: 1,
  prince: 2,
  baron: 2,
  justicar: 3,
  innerCircle: 4,
  bishop: 1,
  archbishop: 2,
  priscus: 1,
  cardinal: 3,
  regent: 4,
  personal1: 1,
  personal2: 2,
  personal3: 3,
  // Laibon titles carry two votes.
  magaji: 2,
  imperator: 3,
  akunanseKholo: 2,
  guruhiKholo: 2,
  ishtarriKholo: 2,
  oseboKholo: 2,
  liaison: 4,
};

/** V5 sects (p. 39). A minion's sect and clan are static facts, set by
 *  fixtures now and parsed from crypt card text at deck import (phase 7). */
export type Sect = "camarilla" | "anarch" | "sabbat" | "independent" | "laibon";

export interface MinionState {
  /** Orun's extra capacity, set only while a card of ANOTHER Methuselah is
   *  being enumerated or resolved (kept by the engine, never serialised
   *  across a decision). */
  orunBoost?: number;
  /** Tremere Convocation is in play (kept current by the engine). */
  convocation?: boolean;
  /** Pool burned for the scarce penalty when this vampire was influenced out. */
  scarcePaid?: number;
  /** Treaty of Laibach is in play (kept current by the engine). */
  treaty?: boolean;
  /** Veil of Darkness: the turn this vampire last played a Discipline card. */
  veilTurn?: number;
  /** Cards held face down and out of play BY THIS VAMPIRE, which it "can
   *  play as if from your hand" (Echo of Harmonies). Distinct from a
   *  permanent's `stored`: the holder is a minion, not a card in play.
   *  docs/echo-of-harmonies-design.md */
  stored?: CardInstance[];
  /** Haven Affinity: this vampire blocked into the current combat. */
  havenSuperior?: boolean;
  /** The event-log index at which this vampire entered play (Toy Chest Test:
   *  "put into play since your last turn"). */
  enteredPlayAt?: number;
  /** What this vampire's card prints for the fields play can rewrite, noted
   *  as it first enters play, so a burned card moved back out of the ash
   *  heap carries none of them (Possession, LSJ 20040726). */
  printed?: { title: MinionState["title"]; sect: MinionState["sect"]; clan: MinionState["clan"]; flight: boolean };
  id: MinionId;
  name: string;
  kind: MinionKind;
  controller: SeatId;
  /** Whose card this is (p. 16 Rules of Card Ownership): "your cards can
   *  become controlled by other Methuselahs but are never owned by them".
   *  Fixed for the game; `controller` may move (Cave of Apples). Optional
   *  so fixtures need not set it — it defaults to `controller` at entry.
   *  Read it, not `controller`, for "their owner's …" effects. */
  owner?: SeatId;
  /** Clan changes in chronological order. Source-less changes are permanent;
   *  card-sourced changes overlay them while that card is in play. */
  clanChanges?: Array<{ clan: string | null; source?: CardInstanceId }>;
  /** Blood counters for vampires; life for allies (the rulebook says ally
   *  life IS blood counters from the bank, p. 22). An ally at 0 is burned;
   *  ally life may exceed `capacity` and does not drain off (p. 11). */
  blood: number;
  /** Vampire capacity; for allies, the printed starting life (reference —
   *  not a cap). */
  /** A vampire "treated as a mortal ally for the duration of the action"
   *  (The Grandest Trick): `kind` reads "ally" and `disciplines` is emptied
   *  until the action is over; the originals wait here.
   *  docs/grandest-trick-design.md */
  asAlly?: { actionId: string; disciplines: Record<string, DisciplineLevel> };
  /** An ally that plays cards "as a vampire with a capacity of N". */
  playsAsCapacity?: number;
  capacity: number;
  /** Permanent printed-capacity adjustment (Dual Form). Unlike an attached
   *  bonus, this survives the creating card and travel to uncontrolled. */
  permanentCapacityDelta?: number;
  /** "+X capacity during this action" (Coagulated Entity) — set when the
   *  action's combat is entered, cleared when the action ends. */
  actionCapacityBonus?: number;
  /** Pool cost as printed — recorded for allies, whose "cost" is what
   *  effects compare against (Cave of Apples: "…equals or exceeds their
   *  capacity or cost"). Undefined for vampires, who use `capacity`. */
  cost?: number;
  strength: number;
  bleedAmount: number;
  locked: boolean;
  /** Wake effect active for the current action — does NOT unlock (p. 44). */
  awake: boolean;
  /** A wake limited to one Discipline's reaction cards (and blocking): "play
   *  reaction cards that require Auspex [aus] as if unlocked" (Helena). Set
   *  only while `awake`. docs/tier0-crypt-abilities-3-design.md §1 */
  wakeLimit?: string;
  inTorpor: boolean;
  /** "…and he or she doesn't unlock as normal during the unlock phase as long
   *  as he or she remains in torpor" (Rowan Ring, Wooden Stake) — stays even
   *  if the card leaves [LSJ 19980831]. */
  noUnlockWhileTorpor?: boolean;
  /** GOING to torpor, not there yet: "only usable when a vampire … is going
   *  into torpor … to prevent that vampire from going to torpor" (Minor
   *  Boon). Set only when some Methuselah could play into the `torpor`
   *  window, which opens once no combat is underway [RTR 19950509-2]; until
   *  then the vampire is neither ready nor in torpor. `other` is the
   *  opposing combatant, kept for the combat-leave hooks (Dead Pool) that
   *  fire when the vampire actually arrives. `rushBy` is the combat's
   *  `CombatFrame.rushBy`, kept for the hooks that fire if it is KEPT OUT
   *  (Bravo: "if he or she is still ready"). docs/boons-design.md §4 */
  torporPending?: { other: MinionId | null; by?: MinionId | null; rushBy?: MinionId | null };
  /** True if this vampire card came from the crypt (e.g. a token vampire
   *  from Childe of the Revolution). A burned token vampire goes back to
   *  crypt, not ash heap. */
  crypt?: boolean;
  /** A LIBRARY card that became a vampire (Abomination). Not a crypt
   *  card: burned, it is only the action card in the ash heap, never a
   *  vampire there [LSJ 20020115]; sent to the crypt, it burns instead
   *  [LSJ 20041201-2]. */
  actionCard?: true;
  /** Unleash Hell's Fury: a frame-local vampire that exists only for this
   *  block attempt. The value is the permanent's card-instance id (also the
   *  minion id); it is never inserted into a seat's minion array. */
  pseudoCardId?: CardInstanceId;
  /** Snapshot of this vampire as it was when burned, for Childe of the
   *  Revolution (a token returning to crypt can come back later). */
  burntVampire?: MinionState;
  /** Discipline name -> level, e.g. { dom: "superior" }. */
  disciplines: Record<string, DisciplineLevel>;
  /** One bleed action per minion per turn (p. 20). */
  bledThisTurn: boolean;
  /** Elen Kamjian's compulsory BASIC bleed was announced this turn. Another
   *  bleed action does not set this; after unlocking she is free to act
   *  [LSJ 20090226 / ANK 20211009-2]. Reset at her controller's unlock phase. */
  mandatoryBleedThisTurn?: boolean;
  /** "Red List minion" — the Red List action's chosen minion (Big Game's
   *  rider). Set by the Red List payoff; absent otherwise. */
  redList?: boolean;
  /** Methuselahs this minion gets +1 bleed and +1 stealth bleeding. */
  linkedSeats?: SeatId[];
  /** Imbued are mortal allies with virtues and Conviction, not vampires.
   *  The flag distinguishes them from other allies without introducing a
   *  third MinionKind through every vampire/ally gate. */
  imbued?: boolean;
  /** Controlled but not ready (Imbued rules §5). */
  incapacitated?: boolean;
  /** "None of your other minions attempted any actions this turn" (Loner).
   *  Set when an action is announced by this minion; reset at its turn start. */
  attemptedActionThisTurn?: boolean;
  /** "…successfully performed an action this turn" (Loner). */
  successfulActionThisTurn?: boolean;
  /** One political action per vampire per turn (p. 24). */
  calledPoliticalThisTurn: boolean;
  /** "…who did not hunt during that minion phase" (Thirst). Set when a
   *  HUNT is announced, not when it succeeds — *"the hunt need not be
   *  successful for a vampire to avoid the effect"* [LSJ 20050727] —
   *  and reset with the rest of the per-turn latches at the controller's
   *  unlock phase. docs/gehenna-events-design.md §2 */
  huntedThisPhase?: boolean;
  /** "Vampires who commit diablerie ignore this effect until a Gehenna
   *  event is played" (The Slow Withering). Set when this vampire
   *  diablerises, cleared for EVERY minion the next time any Gehenna
   *  event is played. docs/gehenna-taxes-design.md §2 */
  ignoresGehennaTax?: boolean;
  /** The `turnNumber` of this vampire's latest diablerie, for "has
   *  committed diablerie since your last turn" (Rogue). Written as the
   *  diablerie happens, because nothing else remembers who diablerized
   *  whom. docs/marked-vampires-design.md §3 */
  lastDiablerieTurn?: number;
  /** Per CLAN of the victim, the `turnNumber` of this vampire's latest
   *  diablerie of a vampire of that clan (Community Justice: "diablerized a
   *  vampire of the same clan as the acting vampire since your last turn"). */
  diablerieClanTurns?: Record<string, number>;
  /** "…unlocks at the end of the turn" (NRA PAC) — recorded on the minion
   *  when the equip succeeds, because the promise outlives the card that
   *  made it [LSJ 20080619]. docs/table-rule-events-design.md §2 */
  unlocksAtEndOfTurn?: boolean;
  /** "If the action to equip with the Powder is successful, unlock the
   *  acting minion during the NEXT DISCARD PHASE" — the same promise as
   *  `unlocksAtEndOfTurn`, kept on the minion for the same reason, and
   *  spent as the next discard phase opens.
   *  docs/equip-unlocks-design.md §2 */
  unlocksInDiscardPhase?: boolean;
  /** "A vampire can gain blood from only one hunting ground each turn" —
   *  reset at the controller's unlock phase. Optional (undefined = false). */
  turnStealth?: number;
  /** Turn number of this minion's latest successful bleed of each Methuselah
   *  (The Treatment). */
  bledSeats?: Record<SeatId, number>;
  usedHuntingGroundThisTurn?: boolean;
  /** Corruption counters on this minion, keyed by the seat that placed them
   *  ("your corruption counters" — The Platinum Protocol, Cave of Apples). */
  corruption?: Record<SeatId, number>;
  /** Named counters sitting on this minion that belong to no particular
   *  Methuselah: "hostage" (Carver's Meat Packing), "nightmare" (Week of
   *  Nightmares). Distinct from `corruption`, which is keyed by the seat
   *  that placed it. */
  counters?: Record<string, number>;
  /** Fixture/import-set title (p. 28); votes derive via TITLE_VOTES.
   *  Null for untitled vampires and all allies. */
  title: VampireTitle | null;
  /** A title whose benefit is lost while the vampire is in a sect it does not
   *  belong to [LSJ 20060904]; restored when the sect fits again. */
  dormantTitle?: VampireTitle;
  /** The clan a justicar / Inner Circle title belongs to. The benefit is
   *  lost while the vampire's clan differs [RTR 20201130, LSJ 20060904]. */
  titleClan?: string;
  /** The turn in whose influence phase this vampire was moved to the ready
   *  region (Legendary Vampire, Paragon, New in Town). */
  influencedTurn?: number;
  /** Printed Blood Brother circle. Undefined vampires are each in a distinct
   * circle of one. New Blood's entry choice is separate because its special
   * text does not apply while the vampire is uncontrolled. */
  printedCircle?: string;
  chosenCircle?: string;
  /** Printed Sterile trait. Cards with requiresNonSterile consult this;
   *  other vampire-creation actions must also implement the rulebook
   *  restriction (glossary, p. 42). */
  sterile?: boolean;
  /** Printed Blood Cursed trait; currently prevents committing diablerie. */
  bloodCursed?: boolean;
  /** Infernal minions do not unlock as normal; their controller may pay pool. */
  infernal?: boolean;
  /** Black Hand and Seraph are independent, non-title traits. */
  blackHand?: boolean;
  seraph?: boolean;
  /** Scarce vampires incur a clan-based pool penalty when influenced out. */
  scarce?: boolean;
  /** Printed restriction on using cards requiring these Discipline codes. */
  cannotUseDisciplines?: string[];
  /** The Path of Enlightenment this vampire follows ("Caine", "Cathari",
   *  "Death and the Soul", "Power and the Inner Voice"), either printed on
   *  the crypt card or joined during the influence phase.
   *
   *  Preserved across temporary sect changes; every gameplay reader MUST
   *  funnel through `vampirePath(m)`, which returns the Path only while the
   *  vampire is Sabbat (VEKN rulebook "Paths of Enlightenment";
   *  docs/paths-of-enlightenment-design.md). */
  path?: string;
  /** The city a city title belongs to — "Camarilla Prince of MELBOURNE"
   *  (p. 39–40). A printed crypt trait, read straight off the card text
   *  like clan, sect and path, and set by the importer. It is the whole
   *  key of a title contest: prince, baron and archbishop of the same
   *  city contest each other. docs/contested-design.md §6 */
  titleCity?: string;
  /**
   * The title claim this vampire is currently CONTESTING (p. 18).
   *
   * "While the title is being contested, the vampires involved in the
   * contest are treated as if they have no title" — so `title` is set to
   * null and the claim parks here. That means every one of the ~30 sites
   * reading `title` is correct with no change and no derived accessor:
   * the field already means "the title you have and benefit from".
   * Winning restores it from here; yielding drops it for good.
   */
  titleContest?: { title: VampireTitle; city?: string };
  /** Explicit non-unique exception for a token or printed crypt card.
   *  Other crypt vampires are unique and may be contested. */
  nonUnique?: boolean;
  /** Clan (e.g. "Gangrel") and sect — static crypt facts for "Requires a
   *  …" gating and clan-locked cards. Null for allies and untagged. */
  clan: string | null;
  sect: Sect | null;
  /** The sect beneath a temporary override (Writ of Acceptance). */
  underlyingSect?: Sect | null;
  /** A recruited ally "cannot act this turn" (p. 22) — blocking is fine.
   *  Cleared at end of turn; NOT set when entering play by other means. */
  cannotActThisTurn: boolean;
  /** "+N stealth during their next action this turn". */
  nextActionStealth?: { amount: number; source: string };
  /** A token vampire still owes the hunt printed on its creation card this turn. */
  mustHuntThisTurn?: boolean;
  /** "…a slave Gargoyle enslaved to the acting vampire's clan" (Create
   *  Gargoyle): the clan this minion is a slave to, where the printed-name
   *  table in slaves.ts cannot say (the token carries the CARD's name). */
  slaveOf?: string;
  /** Dual Form: every vampire of one chain of copies shares this id; when
   *  one leaves the ready region the others burn [LSJ 20050117]. */
  dualGroup?: string;
  /** "Take control of them UNTIL THE END OF YOUR TURN" (Puppet Master
   *  superior) — the seat control goes back to. Every other control
   *  change in the engine is permanent; this one reverts in `endTurn`,
   *  beside `cannotActThisTurn`, and takes everything on the minion back
   *  with it (p. 16). docs/taking-actions-design.md §3 */
  controlRevertsTo?: SeatId;
  /** WHEN the loan above ends. Absent means "the end of your turn", which is
   *  what every borrow meant before Malkavian Dementia arrived with "until your
   *  NEXT UNLOCK PHASE" — a whole turn longer, because the borrower acts with
   *  the minion first and gives it back on the way into their following turn.
   *  A second field rather than a second mechanism: one return address, one
   *  sweep per moment. docs/borrowed-minions-design.md §2 */
  controlRevertsAt?: "endOfTurn" | "borrowerUnlock" | "endOfNextAction";
  /** For `endOfNextAction`: the action the loan was made in. Only a LATER
   *  action ends it — the Marionette's own action does not (Spirit Marionette). */
  controlRevertsAfterAction?: ActionId;
  /** Spirit Marionette: the borrowed minion must bleed its controller's prey
   *  (unless it must hunt) before any non-mandatory action. Cleared when the
   *  loan ends. */
  mustBleedOnLoan?: boolean;
  /** Chain of Command: the group this vampire was put in play with; it must
   *  bleed (unless it must hunt) until the group is moved to the crypt. */
  commandGroup?: string;
  /** Chain of Command: a member of the group has bled successfully. */
  commandSucceeded?: boolean;
  /** Heaven's Gate: no combat, action or block for the rest of the turn. */
  gatedThisTurn?: boolean;
  /** "The chosen minions cannot play reaction cards, block or cast votes
   *  or ballots this turn" (Expulsion). It does NOT stop them acting —
   *  `canAct` is a separate predicate and the card does not say so.
   *  Cleared on TurnBegan. docs/abstain-gate-design.md */
  expelledThisTurn?: boolean;
  /** "Does not unlock as normal during their next unlock phase" in its
   *  one-shot form (Stolen Police Cruiser, On the Qui Vive's ally rider):
   *  consumed by the next unlock sweep. The persistent form lives on the
   *  card in play as PermanentInPlay.preventsUnlock. */
  skipNextUnlock?: boolean;
  /** "Goes to torpor during their next unlock phase" (Cobra Fangs). */
  torporNextUnlock?: boolean;
  /** "In the resulting blood hunt referendum, this vampire gets an additional
   *  2 votes" / "…each anarch gets an additional vote" (Cloak of Blood,
   *  Stealing Years) — seeded on the DIABLERIST by the card that performed
   *  the diablerie and consumed by the hunt it calls, which is the only
   *  referendum the clause can mean. docs/torpor-prey-design.md §4 */
  bloodHuntVoteRiders?: Array<{ minion?: MinionId; sect?: Sect; amount: number }>;
  /** "…gain 1 level of any one Discipline UNTIL YOUR NEXT UNLOCK PHASE"
   *  (Vial of Elder Vitae). The card is burnt to pay for it, so there is
   *  no permanent left to hang a static on and the boost lives on the
   *  minion — the `skipNextUnlock` shape, and cleared at the same one
   *  place: the controller's unlock sweep. Read through `disciplinesOf`,
   *  where it behaves exactly like `PermanentStatics.disciplineBoost`.
   *  docs/burn-the-equipment-design.md §3 */
  disciplineBoostUntilUnlock?: string;
  /** "…gets +N strength until your unlock phase" (Gear Up [vic]): added to
   *  this minion's strength in every combat, cleared in the controller's
   *  unlock sweep beside `disciplineBoostUntilUnlock`. */
  strengthUntilUnlock?: number;
  /** "…until his or her next unlock phase, damage from this vampire's hand
   *  strikes is aggravated" (Mantle of the Bestial Majesty): read by
   *  `strikeIsAggravated`, cleared in the unlock sweep. */
  handStrikesAggravatedUntilUnlock?: boolean;
  /** "This vampire gets SUPERIOR <discipline> until the end of the turn"
   *  (Dive into Madness basic) — a grant at a level, the way an attached
   *  `disciplineGrant` is, but with no card in play to hang it on. Cleared
   *  at the end of every turn. docs/dive-and-divine-design.md */
  superiorUntilEndOfTurn?: string[];
  /** Superior Disciplines a card in play grants by clan (Khazar's Diary).
   *  Mirrored by the engine so `disciplinesOf` needs no state. */
  tableSuperior?: string[];
  /** "May play cards as if he or she possessed all of the chosen Blood
   *  Brothers' Disciplines for the remainder of the action" (Gestalt [SAN]).
   *  Not real Disciplines (`actualDisciplinesOf` leaves them out); cleared
   *  when the action resolves. */
  asIfDisciplinesThisAction?: Record<string, DisciplineLevel>;
  /** Card names this minion "cannot play again this action" (Shape
   *  Mastery); cleared when the action resolves. */
  barredNamesThisAction?: string[];
  /** "During the first round of this combat, that weapon cannot be used"
   *  (Gift of Bellona [VAL]). Lifted at the round boundary or combat end. */
  barredWeapon?: CardInstanceId;
  /** Ids of attached EQUIPMENT entries this minion may not use right now
   *  (its combat side is barred from equipment — Drawing Out the Beast).
   *  DERIVED from the combat frame by `syncEquipmentBars` on every settle;
   *  `ownDisciplines` skips their boosts and grants [RTR 20010710].
   *  docs/equipment-barred-disciplines-design.md */
  barredEquipment?: string[];
  /** +1 level of a Discipline until that Methuselah's next master phase
   *  (Camarilla Vitae Slave) — on the vampire, so it outlasts the card. */
  disciplineBoostUntilMaster?: { seat: SeatId; discipline: string };
  /** Capacity lost to Elixir of Distillation, until the controller spends a
   *  master phase action to lock the vampire. */
  capacityDrain?: number;
  /** "…are considered vampires with capacity X" (Wormwood). */
  capacityCeiling?: number;
  /** Extra blood this minion pays to play the named card again this turn
   *  (superior Nocturn); cleared at the unlock sweep. */
  cardSurcharge?: Record<string, number>;
  /** "…this Tzimisce can burn 1 blood during your NEXT DISCARD PHASE to
   *  unlock" (Fiendish Tongue). The action card that granted it is burnt
   *  at resolution (p. 27), so there is no card in play to hang an
   *  ability on and the permission lives on the minion; the option is a
   *  built-in, the way a granted press or maneuver credit is. Cleared on
   *  TurnBegan — "your NEXT discard phase" is one chance, and the bleed
   *  necessarily happened earlier in the same turn.
   *  docs/last-buildable-design.md §1 */
  discardPhaseUnlock?: boolean;
  /** Card names this minion has played since its controller's last unlock
   *  phase — for "between their unlock phases" limits (On the Qui Vive). */
  playedSinceUnlock: string[];
  /** Vidal Jarbeaux: the requirement kinds (clan, sect, blackhand, seraph,
   *  redlist) he has already met by impersonation this game. */
  impersonationUsed?: string[];
  /** "…cannot perform the same action again this turn" (Change of Target,
   *  Obedience). Action KEYS: the card's name for an action announced by
   *  a card, the `ActionKind` otherwise. Cleared on TurnBegan.
   *  docs/end-action-design.md §4 */
  cannotRepeat?: string[];
  /** Equipment, retainers, and on-vampire masters (Blood Doll). */
  attached: PermanentInPlay[];
  /** True while this card is in the uncontrolled region rather than crypt
   *  or controlled play. Optional so existing fixtures read as controlled. */
  inUncontrolledRegion?: boolean;
  /** Banishment: cards stacked here are OUT OF PLAY until the vampire
   *  returns, unlike Brainwash/Cadet's ordinary uncontrolled attachments. */
  attachmentsOutOfPlay?: boolean;
  /** Advanced rules (p. 38): base and advanced are one card "until the
   *  vampire is burned" — it never merges a second time. */
  merged?: boolean;
}

export interface CardInstance {
  id: CardInstanceId;
  /** Key into the handler registry. */
  name: string;
  /** The seat whose library this card returns to when buried (Heart of Nizchetus).
   *  Defaults to the hand's controller; set explicitly when a card changes hands. */
  owner?: SeatId;
  /** A burnt VAMPIRE's card sitting in its owner's ash heap (p. 34).
   *
   *  Crypt cards have no handler, so every filter that asks the registry
   *  about a card ("is it an ally?", "what does it cost?") already skips
   *  them. This flag exists for the filters that do NOT ask — "a LIBRARY
   *  card at random in their ash heap" (The Gate of Acheron) and plain
   *  count removals — which would otherwise silently start counting
   *  vampires (docs/ledger-closeout.md §9). */
  crypt?: true;
  /** Event-log index at which this card was BURNED FROM PLAY (an ally,
   *  retainer or any in-play card; a discard or a played action never sets
   *  it). "Burned from play since your last turn" (Compel the Spirit)
   *  compares it with `lastTurnEndedAt`, the same clock `enteredPlayAt`
   *  uses. docs/compel-the-spirit-design.md */
  burnedAt?: number;
  /** The Methuselah who CONTROLLED this minion (ally or vampire) as it burned
   *  ("a minion that was controlled by another Methuselah", Daemonic
   *  Possession). Set with `burnedAt`. docs/daemonic-possession-design.md */
  burnedBy?: SeatId;
  /** A burnt retainer's STARTING life of the version that was played (a
   *  superior version may print more life than the basic one), recorded as
   *  it goes to the ash heap. Ghost-Eater reads it. docs/ghost-eater-design.md */
  startingLife?: number;
  /** A burnt vampire's CAPACITY, recorded as it goes to the ash heap.
   *
   *  The ash heap kept a name and nothing else, which is fine while every
   *  reader only counts cards — and wrong the moment one asks a burnt
   *  vampire a question about itself ("gain pool equal to half its
   *  capacity", Redeem the Lost Soul). Going back to the registry by NAME
   *  would work for printed vampires and answer nothing for a TOKEN
   *  vampire, which has no registry entry at all
   *  (docs/token-vampire-design.md). docs/ash-heap-resource-design.md §2 */
  capacity?: number;
  /** The vampire as it was when it burned (its clan, sect, disciplines,
   *  scarce and unique flags), kept so Summon History can put it back
   *  into play from the ash heap. Attachments are not kept. */
  burntVampire?: MinionState;
}

/** Static modifiers a permanent contributes while in play. */
/** What a `PlayCostMod` can key on. A card counts under EVERY type its
 *  printed type line carries, so a dual-typed Action Modifier/Reaction is
 *  a reaction for Consign to Oblivion's purposes. "strike" is narrower
 *  than a type line: a combat card whose chosen mode sets a strike. */
export type PlayCostCardType =
  | "reaction"
  | "combat"
  | "strike"
  | "action"
  | "actionModifier"
  | "master"
  | "ally"
  | "retainer"
  | "equipment"
  | "politicalAction"
  /** Conviction is a printed library card type, not combat or reaction. */
  | "conviction"
  /** Imbued Power is likewise a printed type, not equipment. */
  | "power"
  /** An EVENT (p. 37). Nothing in the pool prices one today, but the type
   *  is printed and `central-queries` requires every library card to name
   *  one — the cost vocabulary is the printed type line, not the set of
   *  types somebody has written a modifier for. */
  | "event";

/**
 * "Cards requiring Dominate cost other minions +1 blood" / "reaction
 * cards cost +1 blood or life" / "recruit ally actions cost this vampire
 * −1 blood or pool" — one shape for every play-cost modifier, read by
 * `playCostFor` in derived.ts (docs/play-cost-design.md §2).
 *
 * Every filter that is PRESENT must match; an absent filter does not
 * constrain. Amounts are signed and the total is clamped at zero.
 */
/** What a "do not replace until …" clause can wait for, when it waits for
 *  an event rather than a phase. docs/gehenna-taxes-design.md §1 */
export type DelayedDrawCondition =
  | "vampireLeavesTorpor"
  | "diablerie"
  | "preyOusted"
  | "anyMethuselahOusted"
  | "titledVampireTorpor"
  /** "…until a vampire becomes a liaison" (Rise of the Nephtali). */
  | "vampireBecomesLiaison"
  /** "…until a vampire SUCCESSFULLY HUNTS" (Restricted Vitae) — released by
   *  `payHunt`, the one place a hunt is known to have gained blood.
   *  docs/hunt-success-design.md §5 */
  | "vampireHunts";

/** Where a card's own "do not replace until …" clause held its draw — one
 *  case per branch of `scheduleReplacement`, so a cancel can take exactly
 *  that hold back. docs/out-of-turn-cancels-design.md §5 */
export type HeldReplacement =
  | { kind: "afterResolve" }
  | { kind: "afterCombat" }
  | { kind: "turn" }
  | { kind: "unlock" }
  | { kind: "condition"; until: DelayedDrawCondition }
  | { kind: "whileInPlay" }
  | { kind: "discard" }
  | { kind: "afterAction"; actionId: string }
  /** An ACTION card's own "do not replace until after this action" (Arson,
   *  Baseball Bat): held on the card play until the card announces its
   *  action, then moved onto that action's `drawAfter`.
   *  docs/equip-unlocks-design.md §3 */
  | { kind: "ownAction" }
  /** A combat card requiring a Discipline, played while the opposing
   *  minion's controller holds a Botched Move: the replacement draw waits
   *  until the as-played window closes, because that card reveals the top of
   *  the library "before drawing to replace". docs/botched-move-design.md */
  | { kind: "asPlayedReveal" };

export interface PlayCostMod {
  /** A modifier an attached card radiates only while its bearer is ready,
   *  or only while the bearer is the acting minion. */
  whileBearer?: "ready" | "acting";
  /** A discount bought by locking a card; only one per played card. */
  lockDiscount?: boolean;
  /** A seat-held modifier that lapses after this turn. */
  untilTurn?: number;
  /** "Cards requiring a Discipline" (Enhanced Coagulant). */
  anyDiscipline?: boolean;
  /** "Cards providing maneuvers and/or presses" (Wave of Lethargy). */
  providesManeuverOrPress?: boolean;
  /** "…this round": set the round it applies to when it is installed. */
  thisRound?: boolean;
  round?: number;
  /** "…cost half as much blood, rounded down" — applied before any
   *  addition or subtraction (The Ankara Citadel). */
  halve?: boolean;
  amount: number;
  /** Which resource the modifier moves. `bloodOrLife` is the
   *  ally-payable form (p. 22) and resolves identically to `blood`
   *  today — see the design doc §4. */
  pays: "blood" | "pool" | "bloodOrLife" | "bloodOrPool";
  cardTypes?: PlayCostCardType[];
  /** Applies only to the corresponding recruit/employ/equip action, not
   *  to a card put in play outside an action (Charisma). */
  actionOnly?: boolean;
  /** Exact printed card name (Villein names *Minion Tap*). */
  cardName?: string;
  /** KRCG abbreviations: the card's chosen mode must require one of
   *  these (Libertas). Uses `CardHandler.requiresDisciplines`, built for
   *  docs/discipline-filtered-design.md. */
  requiresDiscipline?: string[];
  /** "…a ghoul ally REQUIRING A TZIMISCE" (Szlachta Assistant) — the
   *  clan half, off `CardHandler.requiresClans`. */
  requiresClan?: string[];
  /** "…a GHOUL ally" — a printed sub-type, off
   *  `CardHandler.permanentTags`. docs/retainer-wave-design.md §4 */
  tags?: string[];
  /** "NON-combat cards cost Jane +1 blood" — types that exempt a card. */
  excludeCardTypes?: PlayCostCardType[];
  /** "NON-weapon equipment cost her −1". */
  excludeTags?: string[];
  /** "Combat cards that do NOT require Fortitude cost +1". */
  excludeDiscipline?: string[];
  /** "Cards THAT COST BLOOD cost Jenna 1 additional blood". */
  onlyBloodCost?: boolean;
  /** "Cards requiring Hecata AND/OR Oblivion" (Roger de Camden): treat
   *  `requiresClan` and `requiresDiscipline` as a UNION rather than the
   *  default intersection. One modifier rather than two, so a card
   *  matching both is charged once. docs/crypt-wave-4.md §2 */
  clanOrDiscipline?: boolean;
  /** "Minion cards that CHANGE THE TARGET OF A BLEED action cost +1"
   *  (Narrow Minds) — matched on what the card DOES, off
   *  `CardHandler.redirectsBleed`, because the printed clause names an
   *  effect and not a type or a name. docs/events-design.md §3 */
  redirectsBleed?: boolean;
  /** "Reaction cards that grant intercept for this action cost an
   *  additional blood or life" (Din of the Damned) — matched on what the
   *  chosen MODE does, off `CardHandler.grantsIntercept`. */
  grantsIntercept?: boolean;
  /** "Cards requiring 1 or more Disciplines AT THE SUPERIOR LEVEL cost +1
   *  blood" (The Slow Withering) — a property of the chosen MODE, not of
   *  the card, which is why it rides on `PricedCard.requiresSuperior`
   *  rather than on a printed field. docs/gehenna-taxes-design.md §2 */
  requiresSuperiorDiscipline?: boolean;
  /** "Vampires who commit diablerie ignore this effect until a Gehenna
   *  event is played" (The Slow Withering) — the exemption is on the
   *  MINION (`ignoresGehennaTax`), so the modifier only has to say that it
   *  honours one. */
  exemptDiablerists?: boolean;
  /** Whom the modifier charges, relative to the card in play that
   *  radiates it: the minion it sits on, or everyone else. */
  minions?: "bearer" | "others";
  /** Charges ONE named minion ("combat cards cost the OPPOSING vampire
   *  +1 blood", Terror Frenzy superior). Unlike `minions`, this needs no
   *  bearer, so it is what a frame-scoped modifier uses. */
  minionId?: MinionId;
  /** Consumed by the first card it applies to (Unleashing the Bestial
   *  Soul superior, "the NEXT reaction card"). Matched freely during
   *  enumeration and removed only at payment, so enumeration stays a
   *  pure read. */
  once?: boolean;
  /** The card that was locked to buy this (The Shard, London). If the action
   *  it was aimed at is cancelled as played, the card is not locked after
   *  all [LSJ 20090705]. */
  lockSource?: CardInstanceId;
  /** "Once each turn, <this minion> can reduce the cost of a card he plays"
   *  (Nergal). Radiated by the minion's own entry: it is in force until a
   *  card whose cost it actually reduced is PAID FOR, which sets that
   *  entry's `usedThisTurn` (cleared at every TurnBegan — "once during each
   *  player's turn", ANK 20180719-4). A card cancelled before payment spends
   *  nothing (LSJ 20091021-2). docs/nergal-design.md */
  onceEachTurn?: boolean;
  /** "…while this Anarch is acting, attempting to block or in combat"
   *  (Libertas) — the bearer must currently be engaged for the modifier
   *  to bite. Only meaningful on a modifier radiated by a card in play,
   *  where there IS a bearer. */
  whileBearerEngaged?: boolean;
  /** Only while the bearer is the acting minion. */
  whileBearerActing?: boolean;
  /** "In combat, strike cards cost THE OPPOSING MINION +1 blood or life"
   *  (Djeneba), "…cost opposing YOUNGER vampires +1 blood" (Algirdas) —
   *  the payer is whoever is fighting the bearer right now.
   *
   *  A different question from `whileBearerEngaged`, which asks whether
   *  the BEARER is engaged and then charges by `minions`. Resolved off
   *  the live combat frame on every read, never stored: a combat ends
   *  four different ways (docs/retainer-wave-design.md §1).
   *  docs/crypt-wave-5.md §4 */
  opposingBearer?: { youngerOnly?: boolean };
  /** The modifier applies when the card being played TARGETS the minion
   *  this modifier's card sits on ("master cards targeting this minion
   *  cost 1 additional pool", Secure Haven; "Villein costs +1 pool to
   *  play ON THIS VAMPIRE"). A different question from `minions`, which
   *  asks who PAYS — both can hold at once.
   *  docs/granted-bleed-and-target-costs-design.md §2 */
  onTarget?: boolean;
  /** Only a paying vampire of this clan ("cost Harbingers of Skulls you
   *  control"). */
  payerClan?: string;
  /** Only a paying vampire younger than the radiating bearer. */
  payerYounger?: boolean;
  /** "While <this> is ready". */
  whileBearerReady?: boolean;
  /** "Cards named Minion Tap cost YOU +1 pool" (Villein) — the
   *  controlling Methuselah alone, not the whole table. */
  controllerOnly?: boolean;
  /** This modifier was applied by a FRENZY card (Terror Frenzy superior)
   *  — the provenance a "cancel the effects of frenzy cards already used
   *  on this vampire" clause needs to remove exactly what a frenzy card
   *  put there. docs/round-recurring-combat-design.md §6 */
  fromFrenzy?: boolean;
}

/**
 * A static that applies only during certain actions
 * (docs/conditional-statics-design.md §2). Every condition PRESENT must
 * hold; an absent one does not constrain, so `{ stealth: 1 }` alone would
 * be the unconditional case.
 */
export interface ConditionalStatic {
  /** Hand-size statics only: the text does NOT say "while <bearer> is
   *  ready", so the passive applies even while the bearer is in torpor
   *  (Khin Aye; LSJ 20011022 G00107). Default: ready bearers only. */
  activeInTorpor?: boolean;
  /** "The anarch with this equipment …" — a condition on the bearer. */
  bearerSect?: Sect;
  /** "The Akunanse with this equipment …" */
  bearerClan?: string;
  /** "…on actions that require an anarch". */
  actionRequiresSect?: Sect;
  stealth?: number;
  intercept?: number;
  /** Crypt cards carry conditional bleed, strength and votes as freely as
   *  conditional stealth ("while your prey has 10 or fewer pool, Üresség
   *  gets +1 vote and +1 bleed"), so the four traits the engine already
   *  derives are all available here (docs/crypt-wave-1.md §2). */
  bleed?: number;
  strength?: number;
  votes?: number;
  /** "…whose controller controls any Gehenna cards" (Céleste Lamontagne):
   *  a condition on the ACTING minion's Methuselah, read off the board. */
  actingControlsGehenna?: boolean;
  /** "While /<name>/ is ready" — any Methuselah's vampire, not only
   *  one controlled by the bearer. The name is the printed crypt name. */
  readyNamedVampire?: string;
  /** "…you get +1 hand size" (Carmelita Neillson, Khin Aye). Read by
   *  `handSizeOf`, which asks with NO action — so a static combining this
   *  with an action condition would never apply. */
  handSize?: number;
  /** Built-in action kinds (bleed, hunt, diablerize, …). */
  actionKinds?: ActionKind[];
  /** The complement of actionKinds, e.g. "non-hunt actions". */
  excludedActionKinds?: ActionKind[];
  /** A live condition on the Methuselah targeted by a directed action.
   *  Conditions within `minion` are conjunctive; `exists: false` means
   *  that no ready minion matching them may be controlled by the target. */
  targetReady?: {
    exists: boolean;
    minion: {
      kind?: MinionKind;
      clans?: string[];
      sect?: Sect;
      notSect?: Sect;
      titles?: VampireTitle[];
      titled?: boolean;
      minCapacity?: number;
    };
  };
  /** "Recruit and employ actions" — an ally or retainer played as an
   *  action announces as `cardEffect` like any other action card, so what
   *  tells them apart is the printed type of the announcing card. */
  actionCardTypes?: PlayCostCardType[];
  /** "…when bleeding you": the Methuselah recorded when the card was put
   *  on the acting minion (Aversion, Darksight). */
  targetSeat?: SeatId;
  /** "…during actions directed at their controller" (Abbot, Guardian
   *  Angel) — read against the minion this static sits on. */
  directedAtController?: boolean;
  /** "…actions directed at a card you control" (Durok): a minion or permanent
   *  its controller controls is the target; the Methuselah himself is not. */
  directedAtControlledCard?: boolean;
  /** A [MERGED] clause: holds only while the bearer is a merged vampire
   *  (Advanced rules p. 38; Ferox ADV). docs/ash-heap-abilities-design.md §3 */
  whileMerged?: boolean;
  /** "While Dancin' Dana is in combat": the bearer is a combatant. */
  inCombat?: boolean;
  /** "The BEARER WITH AUSPEX [aus] gets +1 intercept" (Bowl of
   *  Convergence) — the first condition that is about the bearer rather
   *  than about the action. Read through `disciplinesOf`, never the
   *  printed field: a granted Auspex switches the card on and losing the
   *  granting master switches it off again, so it cannot be settled when
   *  the card attaches. docs/last-equipment-modifiers-design.md §2 */
  bearerDiscipline?: { discipline: string; level?: DisciplineLevel };
  /** "…during DIRECTED actions" / "…during UNDIRECTED actions" (The
   *  Dowager, Castellan, Ariane). Narrower than `directedAtController`,
   *  which also asks *who* the action names. */
  actionDirected?: boolean;
  /** A condition on the ACTING minion rather than on the action — "−1
   *  intercept against TITLED vampires" (Bret Stryker), "+1 intercept
   *  against YOUNGER Lasombra" (Azucena). `currentIntercept` already
   *  looks the actor up (docs/opposing-statics-design.md), so this costs
   *  a comparison rather than new plumbing.
   *
   *  `younger`/`older` are relative to the BEARER's derived capacity, so
   *  a granted point of capacity counts on both sides. */
  actingMinion?: {
    titled?: boolean;
    clan?: string;
    clans?: string[];
    sect?: Sect;
    kind?: MinionKind;
    younger?: boolean;
    older?: boolean;
    maxCapacity?: number;
  };
  /** Evaluate this static from attachments on the bleed target's minions,
   *  rather than from the acting minion's attachments (Achilles' Heel). */
  fromBleedTarget?: boolean;
  /** The acting vampire's Blood Brother circle (Achilles' Heel). */
  actingCircle?: string;
  /** "…during actions REQUIRING Necromancy [nec]" — read off the
   *  announcing card's chosen mode. */
  actionRequiresDiscipline?: string[];
  /** "…on the first round / any round after the first of combat". */
  combatRound?: "first" | "afterFirst";
  /** "…during actions directed at a location". */
  targetsLocation?: boolean;
  /** "…during actions directed at a Ravnos you control" / "at another
   *  minion you control" — read off the targeted minion. */
  targetMinion?: { controlledByBearer?: boolean; notBearer?: boolean; clans?: string[] };
  /** Only the built-in action, never one announced with a card
   *  ("can bleed with +1 bleed as a Ⓓ action" is an action of its own). */
  builtInOnly?: boolean;
  /** "+N stealth during actions to put vampires in play" (João Bilé) —
   *  read off the announcement's `putsVampireInPlay`. */
  actionPutsVampireInPlay?: boolean;
  /** The attachment's bearer is in torpor (Achilles' Heel). */
  targetMinionInTorpor?: boolean;
  /** "…in combat WITH a Brujah" (Kevin Jackson), "with an ally or younger
   *  vampire" (Ragnar), "with titled vampires" (Roy) — a condition on the
   *  minion on the other side of the live combat.
   *
   *  DERIVED from the frame on every read, never stored: a combat ends by
   *  a strike, by a card, by a combatant leaving play, or by the frame
   *  being popped from three sites, and a flag that must be cleared at
   *  all of them is one that will survive one of them
   *  (docs/retainer-wave-design.md §1). `younger` compares DERIVED
   *  capacity against the bearer's. docs/crypt-wave-3.md §1 */
  inCombatWith?: {
    titled?: boolean;
    clan?: string;
    clans?: string[];
    sect?: Sect;
    kind?: MinionKind;
    younger?: boolean;
    older?: boolean;
    maxCapacity?: number;
    tag?: string;
  };
  /** A condition on the BEARER's controller and the board around them —
   *  "while you have 9 or fewer pool", "while you have the Edge", "while
   *  you control a ready cardinal", "while your prey has 10 or fewer
   *  pool". Every one of these is DERIVED on each read: an oust rewrites
   *  who your prey is, and a pool total moves constantly, so none of it
   *  can be settled when the vampire enters play (the rule
   *  docs/retainer-wave-design.md §1 states). */
  controller?: {
    poolAtMost?: number;
    hasEdge?: boolean;
    controlsReadyTitle?: VampireTitle[];
    /** "While you control NO locations" / "1 or more locations". */
    locations?: "none" | "some";
    preyPoolAtMost?: number;
    /** "While your predator controls more ready minions than you." */
    predatorHasMoreReadyMinions?: boolean;
    /** "…against a Methuselah controlling a Toreador or Ventrue"
     *  (Osvaldo Kühnemann) — a condition on the action's TARGET seat, so
     *  it needs an action to be meaningful. */
    targetControlsClan?: string[];
    /** "…against the Methuselah who has the Edge". */
    targetHasEdge?: boolean;
    /** "If your prey controls a ready <clan> or <clan>" (Jackal). */
    preyControlsReadyClans?: string[];
    /** "While your prey controls no ready <sect> vampires". */
    preyControlsNoReady?: Sect;
  };
}

export interface PermanentStatics {
  /** "Damage inflicted on <this> by a werewolf is aggravated" (Selena). */
  aggravatedFromWerewolf?: boolean;
  /** "The striking vampire gets +N bleed against this minion's controller"
   *  (Unholy Penance): the vampire recorded in the entry's `playedBy` gets
   *  +N bleed when bleeding the Methuselah who controls the bearer. */
  bleedForPlayedBy?: number;
  /** Inscription: which printed version entered play, so the stored card's
   *  matching Blood Sorcery ability is the one the bearer may use. */
  inscriptionLevel?: "basic" | "superior";
  /** "Burn this card during your next unlock phase". */
  burnAtUnlockPhase?: boolean;
  /** "During the attached minion's unlock phase, they burn 1 blood or life. If
   *  they cannot, they go to torpor" (Consignment to Duat). */
  unlockBurnBloodElseTorpor?: boolean;
  /** "During each OTHER Methuselah's unlock phase, they burn N pool if this
   *  vampire is ready" (Contagion [dai]) — read off the bearer in the
   *  unlock sweep; the card's controller is exempt.
   *  docs/contagion-design.md §2 */
  othersUnlockBurnPool?: number;
  /** "Once each combat, this vampire can strike: put 1 corruption counter on
   *  the opposing minion; … burn those counters to steal the opposing minion
   *  after the resolution of this strike (ending combat)" (Contagion [DAI]).
   *  Offered from the bearer's attached card, once per combat per card.
   *  docs/contagion-design.md §3 */
  corruptionStrike?: boolean;
  /** "Goratrix can steal 2 blood as a ranged strike" (Anastasz steals 1): a
   *  strike printed on the vampire, offered every strike, never spent. */
  rangedStealStrike?: number;
  /** "Retainers employed by minions opposing <this vampire> in combat lose
   *  their abilities" (Stanislava) — silenced at combat start, restored at
   *  its end (`PermanentInPlay.silenced`). */
  silencesFoeRetainers?: boolean;
  /** "While Midget is acting or is in combat, animal retainers lose their
   *  abilities" — every animal retainer at the table, for as long as the
   *  bearer is the acting minion or a combatant (`syncAnimalRetainerBar`). */
  silencesAnimalRetainersWhileEngaged?: boolean;
  /** "Tupdogs are not unique" — never contested (crypt cards otherwise all
   *  represent unique minions, p. 17). */
  notUnique?: boolean;
  /** "Ian may play cards that require a Discipline as though he has the basic
   *  level of that Discipline. Each Master: Discipline card placed on him gives
   *  him the superior level." He does not HAVE the Discipline [LSJ 19980303].
   *  docs/play-as-though-design.md */
  playsMissingDisciplines?: boolean;
  /** "This vampire may play other copies of these cards as if he or she had
   *  the Discipline required (if any) at superior" (Inceptor). "These cards"
   *  are the ones stored on this entry. docs/play-as-though-design.md */
  playsStoredCopiesAsSuperior?: boolean;
  /** "If there are any other justicars ready, Anastasz gets 1 fewer vote from
   *  his justicar title." */
  fewerVoteIfOtherReadyJusticar?: boolean;
  /** "The attached minion burns N blood or life each time they announce an
   *  action" (Art's Traumatic Essence): a vampire burns blood, an ally
   *  loses life (an emptied ally burns at the next settle). */
  burnBloodOrLifeOnAction?: number;
  /** "…or attempt to block" — the same burn at each block attempt. */
  burnBloodOrLifeOnBlockAttempt?: number;
  /** "Burn this card after this acting minion enters combat" — the acting
   *  minion is the entry's `linkedMinion`, wherever the card sits. */
  burnWhenLinkedEntersCombat?: boolean;
  /** "…or leaves the ready region" (same link). */
  burnWhenLinkedLeavesReady?: boolean;
  /** Bauble [VIC]: the pair may be burned at any time, not only in the
   *  controller's unlock phase. */
  pairedBurnAnyTime?: boolean;
  /** "Burn this card during your discard phase" (Taking the Skin: Minion) —
   *  swept as its controller's discard phase opens. */
  burnAtDiscardPhase?: boolean;
  /** "Burn this card during THIS VAMPIRE's discard phase" (Antithesis) —
   *  the BEARER's controller's, not the card player's. */
  burnAtBearerDiscardPhase?: boolean;
  /** Armor of Terra [VIS]: the bearer may prevent 1 damage each combat. */
  grantsPrevent?: boolean;
  /** "If he must hunt, he locks and goes to torpor" (Antithesis). */
  huntTorporLocks?: boolean;
  /** "+N stealth when bleeding" on the BEARER's own bleed actions (Taking the
   *  Skin: Minion) — the per-minion sibling of the aura `bleedStealth`. */
  bleedStealth?: number;
  /** "This Laibon gets +1 stealth when hunting" (Earth-Feeder) — the bearer's
   *  own hunt actions, the hunt sibling of `bleedStealth`. */
  huntStealthBearer?: number;
  /** "This vampire can use these counters to pay some or all of the blood
   *  cost of cards they play requiring Chimerstry [chi]" (Fatuus Mastery):
   *  the Discipline; the counters are this entry's own.
   *  docs/fatuus-mastery-design.md */
  countersPayRequiring?: string;
  /** "This vampire may bleed an additional time this turn" (Taking the Skin:
   *  Minion) — one extra bleed, spent on the entry (extraBleedSpent). */
  extraBleed?: boolean;
  /** Sleep Unseen superior: the escape needs the superior level. */
  untargetableNeedsSuperior?: boolean;
  /** Year of Fortune: "each chosen Methuselah gets +1 hand size". */
  handSizeFor?: { seats: string[]; amount: number };
  /** Rumors of Gehenna: two master phase actions instead of one. */
  masterActionsFor?: string[];
  /** Anson, Nana Buruku: "while ready, you get two master phase actions
   *  (instead of one)" (docs/two-master-actions-design.md). */
  twoMasterActionsWhileReady?: boolean;
  /** The Meddling of Semsith: no replacement during any minion phase. */
  noReplaceMinionPhaseFor?: string[];
  /** Blackhorse Tanner: once each turn, bury a card just drawn from the
   *  library and draw another. docs/redraw-once-design.md */
  redrawOncePerTurn?: boolean;
  /** Hidden Pathways: the controller's minions get this much stealth on
   *  non-bleed actions directed at the controller's prey. */
  preyDirectedStealth?: number;
  /** "While <the bearer> is ready, your minions get +N stealth on equip
   *  actions" (Roderick). */
  minionsEquipStealth?: number;
  /** National Guard Support: "minions get -1 stealth on directed actions". */
  directedStealthAll?: number;
  /** Legacy of Pander: each non-titled vampire of the clan gets votes;
   *  copies do not add up [LSJ 20010819]. */
  untitledClanVotes?: { clan: string; amount: number };
  /** "…as though he or she has the superior version" (Infernal Pact). */
  playsSuperior?: string[];
  /** Haven Affinity: superior combat cards when this vampire blocked. */
  havenAffinity?: boolean;
  /** "This vampire is now <clan>" while the card sits on them. */
  becomesClan?: string;
  becomesSterile?: boolean;
  /** "Contracts cannot be placed on <this minion>" (Iliana). */
  noContracts?: boolean;
  bahari?: boolean;
  /** "+1 level of Potence, +1 level of Fortitude" (Proxy Kissed). */
  disciplineBoosts?: string[];
  /** "…must burn 1 blood or life … to perform an action directed at this
   *  Laibon" (Transcendent Laibon): allies and younger vampires. */
  youngerDirectedToll?: number;
  /** True Faith. */
  trueFaith?: boolean;
  burnIfBearerInfernal?: boolean;
  /** "Burn this card if this minion is not ready or has fewer than three
   *  Aye or three Orun". */
  burnUnlessReadyWith?: { names: string[]; min: number };
  /** "Burn this card if this Laibon has more Orun and Aye than his or her
   *  capacity" (Aye, Orun): the names that are counted together. */
  burnWhenOverCapacity?: string[];
  /** "Vampires with basic <discipline> can play combat cards requiring it as
   *  if they had superior" (Tremere Convocation). */
  basicAsSuperiorCombat?: string;
  /** "Burn this card if this vampire gets an Aye" (Pallid). */
  burnIfBearerHas?: string[];
  /** Aye: "If this Laibon burns a minion, equipment, or location in play,
   *  he or she burns one Aye." */
  burnsOneWhenBearerBurns?: boolean;
  /** Orun: "If this Laibon successfully bleeds for more than 2 or
   *  successfully performs an action directed at a non-mortal minion, he or
   *  she burns one Orun." */
  burnsOneOnBigBleedOrNonMortal?: boolean;
  /** Orun: "For non-Orun cards played by Methuselahs other than this
   *  Laibon's controller, this Laibon is considered to have 2 additional
   *  capacity." */
  capacityVsOthers?: number;
  /** The Unmasking: "Allies get +1 intercept against vampires". */
  allyInterceptVsVampires?: number;
  /** Fall of the Sabbat: "There is no Sabbat" - Sabbat vampires are Independent. */
  noSabbat?: boolean;
  /** Fall of the Camarilla: "There is no Camarilla" - Camarilla vampires are Independent. */
  noCamarilla?: boolean;
  /** Blood Weakens: Discipline cards minions play in an action are not replaced until it ends. */
  bloodWeakens?: boolean;
  /** The Fourth Cycle: "Gehenna events cannot be played". */
  noGehennaPlay?: boolean;
  /** Veil of Darkness. */
  veilOfDarkness?: boolean;
  /** "Put pool you burn to unlock infernal minions … on this card". */
  holdsInfernalPool?: boolean;
  /** Treaty of Laibach. */
  treatyOfLaibach?: boolean;
  /** Madness Network: unlocked Malkavians act in any minion phase. */
  madnessNetwork?: boolean;
  /** Enkil Cog: "During any Methuselah's minion phase, this vampire can
   *  lock this card to take an action." The bearer, if ready and unlocked,
   *  may act in another Methuselah's minion phase after locking the card
   *  (docs/enkil-cog-design.md). */
  lockToTakeAction?: boolean;
  /** Political Seizure: contests the card named by `chosenCard`. */
  politicalSeizure?: boolean;
  /** Trophy: Safe Passage. */
  untargetableByOthersWhileReady?: boolean;
  /** Anathema: burned if its blood is reduced to 0 in combat. */
  anathema?: boolean;
  /** First Tradition: The Masquerade. */
  masquerade?: boolean;
  /** Brinksmanship. */
  forcesWithdrawal?: boolean;
  /** Persona Non Grata. */
  noNonAnarchTitle?: boolean;
  /** Persona Non Grata: stealth on directed actions only. */
  directedStealth?: number;
  /** Sabbat Threat. */
  /** Hiding in the Open: cards requiring a non-Laibon title. */
  barsNonLaibonTitleCards?: boolean;
  /** Fata Amria: no cards requiring a superior Discipline. */
  noSuperiorCards?: boolean;
  /** "…can burn this card during their unlock phase instead of unlocking". */
  burnAtUnlockInstead?: boolean;
  /** "During your unlock phase, this vampire burns 1 blood or this card is
   *  burned" (Drink the Blood of Ahriman) — the controller chooses
   *  [ANK 20220503]; a vampire with no blood to burn loses the card. */
  unlockBloodOrBurnCard?: boolean;
  /** "Burn this card if any ranged aggravated damage is inflicted on this
   *  vampire (even if prevented)" (Drink the Blood of Ahriman). */
  burnOnRangedAggravated?: boolean;
  /** "If the anarch with this card is blocked, this card is burned. Then
   *  the blocking minion enters combat with the chosen minion instead"
   *  (The Framing) — read when the bearer's action is blocked. */
  redirectBlockToChosen?: boolean;
  /** "Burn this card if this minion unlocks" (Anima Gathering). */
  burnWhenBearerUnlocks?: boolean;
  /** "During your unlock phase, you may choose not to unlock this minion as
   *  normal" (Anima Gathering). */
  mayStayLocked?: boolean;
  /** The entry's `chosenMinion` gets this much intercept / bleed
   *  (Anima Gathering), wherever the card sits. */
  chosenIntercept?: number;
  chosenBleed?: number;
  /** Mummify: cannot take a leave torpor action; burns on leaving torpor. */
  cannotLeaveTorpor?: boolean;
  burnOnLeaveTorpor?: boolean;
  /** Creeping Infection: the striker may burn it against a block, and at
   *  superior bleeds its host's controller for +1. */
  creeping?: "basic" | "superior";
  /** Tracker's Mark: the vampire who marked this bearer. */
  trackerOf?: MinionId;
  /** "If any of your vampires are blocked, burn this card and your acting
   *  vampire (without combat)" (Millicent Smith). */
  burnWithBlockedActor?: boolean;
  /** "Each <sect> vampire you control gets +1 intercept when attempting to
   *  block actions directed against <sect> vampires you control" (Communal
   *  Haven: Temple). */
  sectShield?: Sect;
  /** "Can heal N non-aggravated damage for each blood burned" (Regenerative
   *  Blood). */
  mendPerBlood?: number;
  /** "This card doesn't unlock as normal" (Corporal Reservoir). */
  cardStaysLocked?: boolean;
  /** "When this minion enters combat" — the bearer's `onCombatBegan` fires. */
  onCombatEntry?: boolean;
  /** A continuous combat layer: the minion opposing the BEARER is considered
   * acting, and the attachment controller gets the listed hand-size bonus.
   * Re-derived while the attachment remains in play (Nar-Sheptha).
   * docs/combat-role-overrides-design.md §1 */
  combatRoleOverride?: { controllerHandSize: number };
  /** "+N stealth when attempting to rescue a vampire from torpor" (Humanitas). */
  rescueStealth?: number;
  /** "Non-changelings cannot block this minion's undirected hunt actions"
   *  (Ravager). */
  undirectedHuntUnblockableByNonChangeling?: boolean;
  /** "Burn this card if this vampire changes sects" (Galaric's Legacy). */
  burnUnlessBearerAnarch?: boolean;
  /** "This vampire gets N additional vote in referendums called by younger
   *  vampires" (Paragon). */
  votesVsYoungerCaller?: number;
  /** "A younger vampire who successfully blocks this vampire burns N blood"
   *  (Paragon). */
  youngerBlockerBurns?: number;
  /** "While this Daughter of Cacophony is unlocked or acting, each unlocked
   *  or acting <clan> gets +1 vote" (Conductor). */
  choirVotes?: string;
  /** "If you would burn more than N pool to a bleed, burn N instead" — a
   *  ceiling on pool burned, not on the bleed (Protected Resources). */
  bleedBurnCap?: number;
  /** "If your predator would get the Edge for successfully bleeding you,
   *  instead you get the Edge" (Edge Vitiation [SER]) — on a seat card: its
   *  controller takes the Edge when their predator's bleed would. */
  edgeToBledSeat?: boolean;
  /** On a seat card (Blessings of the Loa). */
  preyTorporBleed?: { clan: string; minCapacity: number };
  /** "<This> gets +1 strength for each life it has." */
  /** "Any <clan> burns N additional blood when attempting to block an
   *  action" (Giovanni Discrimination) — radiated at the whole table. */
  clanBlockSurcharge?: { clan: string; amount: number };
  /** "During your unlock phase, burn this card to have this vampire gain
   *  enough blood to reach full capacity" (Concert Tour). */
  burnAtUnlockToFill?: boolean;
  /** "…restore this READY <clan> to full capacity" (Emergency Rations): the
   *  burn is not offered while the bearer is in torpor. */
  fillNeedsReadyBearer?: boolean;
  /** "The vampire with this card cannot block this acting vampire" (Blood
   *  Bond, Blackmail) — the acting vampire is the entry's `linkedMinion`. */
  cannotBlockLinked?: boolean;
  /** "Burn this card if this vampire enters combat" (Blithe Acceptance);
   *  with `payBlood`, the vampire may burn that much blood instead. */
  burnOnCombat?: { payBlood?: number };
  /** "The attached minion cannot play cards" (Fantasy World) — every card a
   *  minion plays, whatever its type. Read where `cannotPlayCardTypes` is. */
  cannotPlayAnyCard?: boolean;
  /** "During their unlock phase, they can burn 1 life or 1 blood to burn this
   *  card" (Fantasy World) — asked of the bearer's controller in every unlock
   *  phase; a bearer with nothing to burn is not asked. */
  payToBurnAtUnlock?: boolean;
  /** "He or she may burn this card by burning N blood during his or her
   *  unlock phase" (Blackmail). */
  bearerMayBurnForBlood?: number;
  /** "Burn this card to reduce the attached minion's stealth to 0" (Draba):
   *  the card's CONTROLLER may burn it any time before the bearer's action
   *  resolves (LSJ 20020612); stealth already at 0 or below is left alone
   *  (LSJ 20021211). */
  burnToZeroStealth?: boolean;
  /** "…gets N optional additional strike (limited) each round". */
  additionalStrikeEachRound?: boolean;
  /** "The attached vampire can burn this card in combat to treat aggravated
   *  damage as normal damage until the end of combat" (Chill of Oblivion). */
  burnInCombatForNormal?: boolean;
  /** "The attached minion cannot use additional strikes" (Decompose) — the
   *  bearer is barred in EVERY round of every combat [LSJ 20011214-5]. */
  bearerNoAdditionalStrikes?: boolean;
  /** "Presses cost the attached minion N additional blood or life to use"
   *  (Decompose [THN]) — a cost: no press is offered the bearer cannot pay. */
  bearerPressCost?: number;
  /** "Each round of combat, this vampire gets +X strength, where X is the
   *  damage successfully inflicted on this vampire in the previous round
   *  of this combat" (Ecstatic Agony). */
  strengthFromPrevRoundDamage?: boolean;
  /** "Once per combat, this vampire may press to continue combat if any
   *  damage has been successfully inflicted on him or her in the current
   *  round" (Ecstatic Agony [AUS]). */
  pressOnDamagedOncePerCombat?: boolean;
  /** "…gains N blood after each successful directed action". */
  bloodAfterDirectedAction?: number;
  /** "Reaction cards the attached vampire plays while locked are canceled as they
   *  are played (their cost must be paid still)" (Blood of Sandman [THA]) [G00155]. */
  cancelsBearerReactionsWhileLocked?: boolean;
  /** A card put ON AN EQUIPMENT (tag `onCard:<id>`; Blood Tempering): "this melee
   *  weapon inflicts +N damage each strike" — read where the strike's damage is
   *  decided, and only when the strike already deals damage [RTR 19960221, G00148]. */
  equipmentMeleeDamageBonus?: number;
  /** "If this equipment prevents damage in combat, it can prevent N additional
   *  point(s)" — read where an equipment's prevention is applied. */
  equipmentPreventBonus?: number;
  /** "…gains N additional vote unless he or she has a title" (Bloodbath). */
  votesIfUntitled?: number;
  /** "This vampire gets X additional votes, where X is the number of ready
   *  Black Hand vampires YOU control" (Black Hand Emissary) — read live from
   *  the card's current controller. */
  votesPerReadyBlackHand?: boolean;
  /** "+1 vote for each ready unique infernal vampire you control" (Xeper). */
  votesPerReadyUniqueInfernal?: boolean;
  /** "During each political action, this Seraph gets X additional votes,
   *  where X is the number of Gehenna cards in play" (Emergency Powers) —
   *  read live, political referendums only. */
  votesPerGehennaCard?: boolean;
  /** "If there are no Gehenna cards in play, burn this card" — swept in
   *  `burnLapsedBoons`, so it holds whichever way the table moved. */
  burnWhenNoGehenna?: boolean;
  /** "This Sabbat vampire is Black Hand" (Blooding). */
  grantsBlackHand?: boolean;
  /** Cadet: Black Hand only while this Sabbat vampire is CONTROLLED. */
  grantsBlackHandWhileControlled?: boolean;
  /** "That Black Hand vampire … is a Seraph" (Seraph). */
  grantsSeraph?: boolean;
  /** "Vampires with a capacity less than N do not unlock as normal" (Snipe
   *  Hunt), whoever controls them. */
  noUnlockBelowCapacity?: number;
  /** Brainwash: no transfers may move counters to or from this particular
   *  uncontrolled vampire. Other blood movement and influencing out remain. */
  blockTransfersOnThisMinion?: boolean;
  /** Blood moved from the blood bank to the bearer as the card enters play. */
  bloodOnEnter?: number;
  strengthPerLife?: boolean;
  /** "+1 bleed for each life above N it has" (Cãoera). */
  bleedPerLifeAbove?: number;
  /** "Each strike or damaging effect made against him inflicts 1 less
   *  damage"; `fromMinion` limits it to the opposing minion's. */
  damageReduction?: { amount: number; fromMinion?: boolean };
  /** "He is immune to non-aggravated damage." */
  immuneNonAggravated?: boolean;
  /** "This vampire inflicts no damage in combat" (Ex Nihilo): every packet
   *  the bearer would inflict as a combatant (strikes, damage effects) is
   *  dropped; environmental and retainer damage is not theirs. */
  dealsNoCombatDamage?: boolean;
  /** "Not affected by damage from melee weapons." */
  immuneMeleeWeapons?: boolean;
  /** "Immune to damage from weapons" (Mictlantecuhtli), any range and
   *  including non-preventable weapon damage. */
  immuneWeapons?: boolean;
  /** Strikes against this bearer cost blood/life. The opposing minion may
   *  decline unless their strike was committed (Lucian, the Perfect). */
  bearerStrikeTax?: {
    amount: number;
    mayDecline: boolean;
    declineOnlyIfUncommitted?: boolean;
  };
  /** "If any effect does more than N damage, ignore the excess." */
  maxDamagePerEffect?: number;
  /** "Opposing vampires with capacity N or less cannot strike in the first
   *  round." */
  weakFoeCannotStrikeFirstRound?: number;
  /** "Burn this card if this vampire is not infernal" (Maleficia, Striga). */
  burnUnlessBearerInfernal?: boolean;
  /** An infernal minion that is not a crypt card (Herald of Topheth). */
  infernal?: boolean;
  /** "If <this> blocks a directed action, set the range for the first
   *  round of the resulting combat to close." */
  directedBlockStartsClose?: boolean;
  /** "<This> cannot take actions." */
  cannotTakeActions?: boolean;
  /** "Once each combat, gets an additional strike (limited)", mandatory
   *  [PIB 20121028] — granted in the first round. */
  additionalStrikeOnceEachCombat?: boolean;
  /** "Bearer may prevent N damage from each melee weapon strike made
   *  against them" (Bundi). Applied as the damage is inflicted. */
  preventMeleeStrike?: number;
  /** "+X bleed, where X is the amount of blood on this card" (Inveraray). */
  bleedPerCounter?: boolean;
  /** "During an action, if a vampire plays an action modifier requiring one
   *  of these, the bearer gets +N intercept, even if not yet needed"
   *  (Phased Motion Detector). Once per action. */
  interceptOnModifier?: { disciplines: string[]; amount: number };
  /** "During your discard phase, draw 1 card, then discard 1 card"
   *  (André the Manipulator). */
  discardPhaseDrawDiscard?: { amount?: number };
  /** Other vampires contesting this bearer's title must yield at unlock. */
  forceTitleContestYield?: boolean;
  /** This permanent grants its bearer Flight; a retainer's own tags do not. */
  grantsFlight?: boolean;
  /** "This ally cannot have or use equipment (or retainers)" (Bone
   *  Shambler, Gravebound Drone) — a gate on OPTIONS: the minion is never
   *  offered as a bearer, which covers "have" and "use" at once.
   *  docs/wraith-zombie-design.md §4 */
  cannotBeEquipped?: { retainers?: boolean;
    /** "He can equip with an equipment that is a location when in play"
     *  (Enkidu, LSJ 20050315) — location equipment does not count. */
    exceptLocations?: boolean };
  /** "<This minion> cannot play action cards" (Beast, The Leatherface of
   *  Detroit) — Action, Equipment, Retainer and Ally cards, the rulebook's
   *  "action cards". A bar on playing the CARD: an action a card in play
   *  grants (Vast Wealth fetching a location) is untouched [LSJ 20050413]. */
  cannotPlayActionCards?: boolean;
  /** "If <this minion> successfully performs an action to employ a
   *  retainer, he unlocks at the end of the turn" (Enkidu). */
  unlockAfterEmploy?: boolean;
  /** "While this card has N or more counters, <clan> get superior
   *  <discipline>" (Khazar's Diary); mirrored onto `tableSuperior`. */
  clanSuperiorAtCounters?: { clan: string; discipline: string; counters: number };
  /** A card from an ash heap standing in play as something else (Khazar's
   *  Diary wraith): when it leaves it goes back as ITSELF, not burned from
   *  play. */
  representsCard?: { name: string; crypt?: boolean; capacity?: number; burntVampire?: MinionState };
  /** May possess weapons but cannot activate or strike with them (Howler). */
  cannotUseWeapons?: boolean;
  /** "The attached minion gets a strength of 0" (Erosion): resets BASE
   *  strength to this number; every +X strength effect then adds to it, and
   *  a later reset (Torn Signpost's combat override) wins [LSJ 19971211-2]. */
  baseStrengthReset?: number;
  /** "…cannot use melee weapons" (Erosion) — a card on the minion, so the
   *  weapon entries are gated by `cannotUseEquipmentEntry`. */
  cannotUseMeleeWeapons?: boolean;
  /** "This vampire cannot have or use any ranged weapons except the Ivory
   *  Bow" (Anachronism). Read where a weapon is offered to the bearer. */
  cannotHaveRangedWeapons?: boolean;
  /** The bearer cannot take any hunt action (Talbot's Chainsaw). */
  cannotHunt?: boolean;
  /** "If they must hunt, they go to torpor instead" (Pulled Fangs). */
  huntBecomesTorpor?: boolean;
  /** "This ally cannot gain life" (Rotting Behemoth) — read in the
   *  `BloodGained` applier, so burning and paying are unaffected. */
  cannotGainLife?: boolean;
  /** "The attached minion cannot gain blood or life" (Blood Clots) — any
   *  gain goes to the blood bank instead, vampire or ally. Read in the
   *  `BloodGained` applier. */
  cannotGainBlood?: boolean;
  /** "This ally cannot be the target of directed actions requiring
   *  Dominate [dom] or Presence [pre]" (Aggressive Corpse). Keyed on what
   *  the CARD being played requires, not on what the actor happens to
   *  have — the sibling of `untargetableExceptDiscipline`, which asks
   *  about the actor. Read through `untargetableBy`, so every one of its
   *  eight call sites honours it at once.
   *  docs/library-audit.md §2 */
  untargetableByDisciplines?: string[];
  /** "In combat, strikes made by this ally cannot be dodged" (Aggressive
   *  Corpse). Checked against the STRIKER at resolution rather than
   *  stamped onto each Strike as `Strike.undodgeable` is: the minion can
   *  strike by hand, by weapon or by a granted strike, and a flag that
   *  every construction site must remember is one a new site will forget.
   *  docs/library-audit.md §2 */
  strikesUndodgeable?: boolean;
  /** "Move 1 blood or life from the opposing minion to this card even at
   *  long range each round … after combat ends move half, rounded up, to
   *  this vampire and burn this card" (Darkness Within). */
  combatSiphon?: number;
  /** "BURN THIS CARD AT THE END OF COMBAT or if the combat is canceled"
   *  (Blood Brother Ambush) — an ally that exists only for one fight.
   *  Read at the single `CombatEnded` site, and at the cancel, so both
   *  halves of the sentence are one check.
   *  docs/no-combat-design.md §3 */
  burnAtCombatEnd?: boolean;
  /** "\<This minion\> strikes with FIRST STRIKE" (Muddled Vampire Hunter,
   *  Meat Hook's grant) — read off the STRIKER at resolution for the same
   *  reason `strikesUndodgeable` is: a minion strikes by hand, by weapon
   *  or by a granted strike, and a flag every construction site has to
   *  remember is one a new site will forget.
   *  docs/first-strike-design.md §1 */
  firstStrike?: boolean;
  /** "During the first round of each combat, this ally can burn 1 life to
   *  get 1 press" (Rotting Behemoth SUPERIOR). Identical in shape to
   *  `allyAbilities.burnLifeForPress` and read by the same code — the
   *  difference is only where it can be declared: `allyAbilities` is
   *  card-level, and this clause belongs to one MODE, which per-mode
   *  statics already express. docs/wraith-zombie-design.md §4 */
  pressForLife?: { life: number; firstRoundOnly?: boolean; selfOnly?: boolean };
  /** "During your unlock phase, BURN THIS ALLY" — and, at superior, "you
   *  can burn N pool instead" (Spectral Servitor). The upkeep of a ghost
   *  that will not stay. Per-mode, so it lives in statics. */
  unlockSelfBurn?: { payPoolInstead?: number };
  /** "During your unlock phase, \<this ally\> burns 1 LIFE" (Gregory
   *  Winter) — the softer sibling of `unlockSelfBurn`: an ally's life IS
   *  its blood (p. 11), so at 1 life this is the same thing, and the
   *  engine's ordinary "an ally at 0 life leaves play" handles it.
   *  docs/plain-allies-design.md §5 */
  unlockBurnLife?: number;
  /** "Burn this ally if he blocks a vampire, before block resolution". */
  burnOnBlockingVampire?: boolean;
  /** "Cards requiring <discipline> can neither be played while this minion
   *  is acting, blocking, or in combat, nor target it". */
  barsDisciplinePlay?: string;
  /** "In the first round of combat with a vampire who has played a card that
   *  requires Auspex during this action, that vampire cannot use any
   *  maneuvers or strikes" (Ossian). */
  blindsAuspexUsers?: boolean;
  /** "Gains 1 life at the end of each round for each blood the opposing
   *  vampire used to heal damage or prevent destruction that round". */
  feedsOnFoeHealing?: boolean;
  /** "When a minion you control would enter combat with an acting minion, you
   *  may lock this ally to … enter combat with the acting minion instead". */
  guardSwap?: boolean;
  /** "Plays cards … as an <sect> vampire" (Vivienne Géroux). */
  playsAsSect?: Sect;
  /** Requirement impersonation (docs/requirement-impersonation-design.md):
   *  "all" = Mata Hari (any clan/sect requirement, every time); "once" =
   *  Vidal Jarbeaux (clan, sect or non-infernal trait, each once a game). */
  impersonatesRequirements?: "all" | "once";
  /** "<This vampire> can play cards requiring a prince as if he were a
   *  prince" (Addison Payne, Karl Schrekt). Read by `meetsRequirements` for
   *  a card's own `requiresTitle` clause — the playing vampire's title only;
   *  a card that needs a prince the CONTROLLER controls is not about the
   *  vampire. */
  playsAsTitle?: VampireTitle[];
  /** "Can play cards requiring a Tremere as if he were a Tremere"
   *  (Abraham Mellon). Same reader as `playsAsTitle`. */
  playsAsClan?: string[];
  /** "While he has no title, he gets +1 vote for each ready titled vampire
   *  controlled by other Methuselahs" (Gerald Windham). Votes, no title
   *  [ANK 20190725]. */
  votesPerOtherTitled?: boolean;
  /** "Red List." printed on a card in play. */
  printedRedList?: boolean;
  /** "If a minion controlled by your prey would be burned, instead remove it
   *  from the game and put 1 soul counter on this card" (Charigger). */
  reapsPreyMinions?: boolean;
  /** "If the employer is about to be burned, their controller can put this
   *  card on another minion" (Charnas). */
  movesWhenBearerBurns?: boolean;
  /** "If that vampire is burned, put this card on the vampire who brought
   *  this card into play" (Death Pact): the bringer is `entry.chosen`. */
  movesToBringerWhenBearerBurns?: boolean;
  /** "Once each combat, the vampire with this retainer may treat one
   *  aggravated damage inflicted on him or her as normal" (Death Pact). */
  oneAggravatedAsNormalPerCombat?: boolean;
  /** The life the retainer this card represents started with — what it has
   *  again when it moves (Death Pact: 2, or 3 at [NEC]). */
  retainerStartingLife?: number;
  /** "The AKUNANSE with this equipment has an additional level …": the
   *  boost on this entry counts for that clan alone. */
  boostOnlyClan?: string;
  /** "…an optional press to end combat on the first round". */
  firstRoundEndPress?: number;
  /** "An opposing minion can strike: steal this equipment." */
  foeStrikeSteal?: boolean;
  /** "The vampire with this equipment is considered a <sect> vampire" (Writ
   *  of Acceptance): overrides the underlying sect while in play. */
  sectOverride?: Sect;
  /** "The bearer cannot have or be the target of cards requiring Malkavian,
   *  Malkavian antitribu, Dementation or Serpentis" (Martinelli's Ring). */
  ringWard?: boolean;
  /** "During undirected actions and actions not directed at this vampire, he
   *  or she cannot block or play reaction cards" (Polaris Coach). */
  onlyTargetedBlocks?: boolean;
  /** Optional maneuvers during the first round of each combat. */
  bearerFirstRoundManeuver?: number;
  /** "Cannot be the target of a directed action performed by an ally or a
   *  vampire with capacity N or less". */
  untargetableByWeak?: number;
  /** "If another Methuselah's card would burn a location you control, you
   *  can instead burn this ally". */
  guardsLocations?: boolean;
  /** "Once each turn, may play a card that requires <Discipline>" — the
   *  limit on a plays-as-a-vampire ally. */
  playsAsVampireOncePerTurn?: boolean;
  /** "If a second copy of a unique equipment you control would enter play,
   *  instead it is burned". */
  burnsRivalEquipment?: boolean;
  /** "This vampire gains N blood when a Gehenna event is played". */
  gainOnGehenna?: number;
  /** The i-th counter on this card grants one level of the i-th
   *  Discipline; one counter is added each unlock phase (Seal of
   *  Veddartha). */
  counterDisciplines?: string[];
  /** "At close range, a vampire with <discipline> may destroy this weapon
   *  as a strike with first strike that costs N blood" (Meat Hook). */
  foeStrikeDestroy?: { discipline: string; blood: number };
  /** "After this vampire successfully hunts, burn this card". */
  burnOnBearerHunt?: boolean;
  /** "This acting vampire gets +N intercept when attempting to block the
   *  bearer" — for the minion recorded as having played the card. */
  interceptForPlayer?: number;
  /** "If this retainer would burn a life or be burned, this minion burns a
   *  blood or life instead; if it cannot, it is burned" (Ilomba). */
  lifeFromBearer?: boolean;
  /** "+N intercept against the chosen minion; blocking it, may burn this
   *  to cancel combat and unlock" (Canopic Jar). */
  watchChosen?: { intercept: number; burnChosen?: number };
  /** "If this minion blocks the chosen minion, their controller plays with an
   *  open hand during the resulting combat" (Divine Sign [NEC]) — derived on
   *  read from the live combat frame, never stored. */
  openHandWhenBlockingChosen?: boolean;
  /** Placed by its controller on an opposing minion, who burns 2 blood in
   *  each of that Methuselah's unlock phases (Shackles of Enkidu). */
  shackled?: boolean;
  /** "Actions directed at this minion cost N additional pool". */
  directedPoolTax?: number;
  /** "This card cannot be contested. If a card would contest it, instead
   *  it is burned." */
  uncontestable?: boolean;
  /** "If this location is burned, this minion takes N unpreventable
   *  environmental damage". */
  damageBearerWhenBurned?: number;
  /** "This equipment cannot be moved or stolen" (Vial of Zapathasura's Vitae). */
  unmovable?: boolean;
  /** "If this equipment is burned, send this vampire to torpor". */
  torporBearerWhenBurned?: boolean;
  /** "A vampire stealing life from this minion takes 1 damage for each
   *  point stolen". */
  stealBloodBites?: boolean;
  /** "This ally can play NON-ACTION cards requiring basic \<D\> as a
   *  vampire" (Spectral Servitor) — p. 11's play-as-a-vampire rule with
   *  the action half withheld. `playsAsVampire` puts the Disciplines on
   *  the ally and every enumerator reads `disciplinesOf`, so the
   *  restriction is one gate where ACTION cards are offered. */
  playsAsVampireNonActionOnly?: boolean;
  /** "During a bleed action, LOCK ANOTHER COPY of this ally you control
   *  (or burn 1 life from one) to give this ally +N bleed" (Bone Shambler,
   *  Gravebound Drone superior). "Another copy" is a QUERY over minions
   *  with the same name, not stored state (§3). */
  bleedFromCopy?: { cost: "lockCopy" | "burnCopyLife"; amount: number };
  /** "During a bleed action, a \<clan\> you control can burn N blood to
   *  give this ally +M bleed" (Bone Shambler superior). */
  bleedFromClanBlood?: { clan: string; blood: number; amount: number };
  /** "This ally can burn N life to prevent M damage to ANOTHER COPY of
   *  this ally you control in combat" (Gravebound Drone) — the preventer
   *  is not the victim, which is what `preventDamageFor` exists for. */
  preventForCopy?: { life: number; amount: number };
  /** "+N bleed FOR EACH \<tagged\> card attached to him" (Hesha Ruhadze,
   *  "each unique equipment"). A count over the bearer's own attachments,
   *  so `currentBleed` needs no registry: uniqueness rides in as a tag
   *  (docs/crypt-wave-4.md §3). Every tag listed must be present. */
  bleedPerAttached?: { tags: string[]; amount: number };
  handSize?: number;
  /** "+1 hand size for each research counter on her" (Nahir): the bearer's
   *  own self-entry counters, read ready or not [ANK 20191218]. */
  handSizePerOwnCounter?: boolean;
  /** "This vampire can burn this card to prevent N (non-aggravated)
   *  damage in combat" (Wall of Filth).
   *
   *  DENORMALIZED onto the entry rather than read back off the spec,
   *  because Wall of Filth's two modes differ by exactly the
   *  `nonAggravated` half: a handler-level lookup finds the FIRST mode's
   *  clause and would give the superior the basic's filter. The same
   *  reason `isMaster` and `frenzyOnOpponent` are stamped onto their
   *  frames. docs/combat-attachments-design.md §3 */
  burnToPrevent?: { amount: number; nonAggravated?: boolean };
  /** "This vampire can burn this card to reduce the cost of a COMBAT CARD
   *  they play by N blood" (Focus the Blood) — a one-shot `playCostMod`
   *  the BEARER spends, offered as an ability of the attached entry. The
   *  blood is already on the card; burning it is how it is spent.
   *  docs/before-range-attachments-design.md §3 */
  burnToDiscountCombatCard?: number;
  /** "Recruit ally actions cost this vampire −1 blood or pool"
   *  (Charisma), "cards requiring Dominate cost OTHER minions +1 blood"
   *  (Libertas), "Minion Tap costs you +1 pool" (Villein) — a play-cost
   *  modifier radiated by a card in play.
   *  docs/play-cost-design.md §2 */
  playCostMod?: PlayCostMod;
  /** Additional simultaneous modifiers from one permanent (e.g. Villein). */
  playCostMods?: PlayCostMod[];
  /** "+1 hand size for each counter on this card" (Visit from the
   *  Capuchin) — a hand size that moves with the counters
   *  (docs/counter-sinks-design.md §3). */
  handSizePerCounter?: boolean;
  /** "EACH METHUSELAH gets +N hand size for each VICTORY POINT he or she
   *  has" (The Bitter and Sweet Story) — a cross-table static: it is read
   *  off whoever's card it is, but it pays out to every seat against
   *  their own victory points. docs/events-design.md §2 */
  handSizePerVictoryPointAll?: number;
  /** "A Methuselah cannot gain pool during their own turn unless they have
   *  the Edge or at least 1 victory point (instead, any pool they would
   *  gain goes to the blood bank)" (The Rising). Applies to EVERY seat,
   *  wherever the card sits. docs/gehenna-taxes-design.md §3 */
  barsPoolGainOnOwnTurn?: boolean;
  /** "Actions performed by vampires in torpor cost +N blood" (Torpid
   *  Blood) — charged at announcement, and gated there too, so a torpor
   *  vampire is never offered an action it cannot pay for. */
  torporActionTax?: number;
  /** "Each Methuselah must pay an ADDITIONAL POOL to use a discard phase
   *  action to discard a card" (Camarilla Threat) — a table-wide tax,
   *  summed by `tableStatic` wherever the card sits.
   *  docs/table-referendums-design.md §3 */
  discardActionPoolTax?: number;
  /** "When any Methuselah moves a vampire from uncontrolled to
   *  controlled, he or she burns 1 ADDITIONAL POOL" (Masquerade
   *  Enforcement). docs/table-referendums-design.md §4 */
  influenceOutPoolTax?: number;
  /** "When a Methuselah uses a discard phase action to discard a card,
   *  they don't draw to replace that card until their next unlock phase"
   *  (Port Authority). Table-wide, from one seat's play area.
   *  docs/table-rule-events-design.md §1 */
  barsDiscardReplacement?: boolean;
  /** "Any minion who successfully performs an equip action unlocks at the
   *  end of the turn" (NRA PAC). The promise is made when the equip
   *  succeeds and is kept even if this card has since left play
   *  [LSJ 20080619]. docs/table-rule-events-design.md §2 */
  unlockAfterEquip?: boolean;
  /** "When a minion EQUIPS with the Helicopter, lock it" — the card comes
   *  into play locked, and "it" is the card, not the minion (who locked at
   *  announcement anyway). The distinction the rulings draw is the PATH:
   *  *"if directly put (and not equipped) on the vampire, it is not
   *  locked"* [LSJ 20090415] [LSJ 20100119] but *"it comes locked if it is
   *  equipped, even in a non-standard fashion"* [LSJ 20100119] — so this
   *  fires in `enterPermanent`, the shared equip pipeline, and never on
   *  the `putsInPlayOnSuccess` / `attachOnSuccess` paths.
   *  docs/vehicles-and-havens-design.md §2 */
  locksOnEquip?: boolean;
  /** "Blood hunt referendums get an additional N votes AGAINST the
   *  referendum" (Urban Jungle) — counted in the tally, not cast by
   *  anyone. docs/table-rule-events-design.md §3 */
  bloodHuntVotesAgainst?: number;
  /** "This card comes into play with N counters" (Fueled by Heart's
   *  Blood) — applied as the permanent enters, so the clock is already
   *  running when the first "as played" window opens.
   *  docs/counter-clock-events-design.md §1 */
  startsWithCounters?: number;
  /** Burn this permanent when it has no counters (Ablative Skin). */
  burnWhenCountersEmpty?: boolean;
  /** "After another Gehenna event is played, burn 1 counter from this
   *  card" — a clock that runs DOWN, driven by other cards being played.
   *  docs/counter-clock-events-design.md §1 */
  burnCounterOnGehennaEvent?: boolean;
  /** "Blood hunts cannot be called on vampires with capacity greater than
   *  the number of counters on this card who diablerize a YOUNGER
   *  vampire" (Fueled by Heart's Blood). Reads this entry's counters, so
   *  it is a static that names a clock rather than a fixed number. */
  barsBloodHuntAboveCounters?: boolean;
  /** "When a vampire with capacity less than X is blocked WHILE HUNTING,
   *  where X is the number of counters on this card, burn that vampire
   *  and all the counters on this card" (Dr. Marisa Fletcher, CDC).
   *  docs/counter-clock-events-design.md §2 */
  blockedHuntBurn?: boolean;
  /** "If an ALLY is burned in combat with an acting vampire, add 1 counter
   *  to this card and inflict N unpreventable environmental damage on the
   *  acting vampire AFTER THE COMBAT ENDS. If this card has M counters,
   *  burn it" (FBI Special Affairs Division).
   *  docs/counter-clock-events-design.md §3 */
  allyBurnedInCombat?: { damage: number; burnAt: number };
  /** "If an ally opposing this vampire in combat would be burned, instead
   *  steal and lock the ally; if the ally has lost their last life, they
   *  gain 1 life" (The Book of Going Forth by Night). Read off the bearer
   *  while the ally's burn is decided, in `burnDepleted`. */
  stealOpposingAllyInsteadOfBurn?: true;
  /** "Rescuing an OLDER vampire from torpor costs +N blood" (Torpid
   *  Blood). Older = greater capacity; the rescuer pays the extra. */
  olderRescueTax?: number;
  transfers?: number;
  /** "You cannot use transfers to move counters to or from your
   *  uncontrolled minions" (King's Rising) — the transfer BAN, read by the
   *  influence-phase enumerator. It bars the two transfers that move
   *  counters and leaves the crypt draw and the free influence-out alone,
   *  which is what the card says. docs/transfer-currency-design.md §3 */
  barsUncontrolledTransfers?: boolean;
  /** "Every \<clan\> burns 1 ADDITIONAL blood to unlock during his or her
   *  controller's unlock phase" (Whispers of the Nictuku) — a price on
   *  every vampire of that clan AT THE TABLE, charged by a card that sits
   *  in one seat's play area. A vampire who cannot pay does not unlock.
   *  docs/transfer-currency-design.md §4 */
  clanUnlockSurcharge?: { clan: string; blood: number };
  /** "The attached minion burns N additional blood to unlock during their
   *  unlock phase" (Extortion [ser]) — the BEARER's price. Allies are not
   *  charged (see `unlockSurchargeFor`). */
  bearerUnlockSurcharge?: number;
  /** Applies to the bearer (equipment/retainers). */
  intercept?: number;
  /** Stealth/intercept that applies only during CERTAIN actions
   *  ("+1 stealth during diablerie actions", "−2 stealth during bleed
   *  actions", "+1 intercept during actions directed at their
   *  controller") — a list, because one card can carry two, and signed,
   *  because Codex of the Edenic Groundskeepers is a penalty.
   *  docs/conditional-statics-design.md §2 */
  conditional?: ConditionalStatic[];
  /** "This vampire cannot recruit allies or employ retainers"
   *  (Depravity) — printed card types the bearer may not play as an
   *  action. The mirror of a conditional bonus, read off the same
   *  `CardHandler.costTypes` answer. */
  cannotPlayCardTypes?: PlayCostCardType[];
  /** "They cannot play cards named /Torn Signpost/" (Preternatural
   *  Strength) — by NAME rather than by printed type, and unlike
   *  `cannotPlayCardTypes` it is not limited to cards played as an
   *  action: Torn Signpost is a COMBAT card. Read inside `canPlayMode`,
   *  the single per-minion gate every compiler already funnels through,
   *  so a new card type cannot miss it (docs/ledger-closeout.md §2). */
  cannotPlayCardNames?: string[];
  /** "In combat, opposing vampires cannot play cards requiring [dem],
   *  [chi], [dom] or [pre]. If this vampire attempts to block, the acting
   *  vampire cannot play action modifier cards requiring any of those
   *  Disciplines until the end of the action" (Blessing of Chaos; the
   *  block clause runs from the attempt even if it fails to block, LSJ
   *  20080818). Read in `canPlayMode`; docs/blessing-discipline-bar-design.md */
  barsOpposingDisciplines?: string[];
  /** "Minions cannot perform actions requiring [dem], [chi], [dom] or
   *  [pre] directed at this vampire" (Blessing of Chaos, [DEM]) — a bar on
   *  the options that name the bearer as their target. */
  barsDirectedActionDisciplines?: string[];
  /** "Allies AND vampires with capacity 3 or less cannot block this
   *  vampire" (Rexton "Savage" Abernathy) — a persistent BAR on who may
   *  attempt, keyed on the blocker, where `blockToll` beside it is a
   *  price. The English "and" is a UNION of two groups, the reading
   *  recorded in docs/opposing-statics-design.md, and it is matched with
   *  the same `blockerMatchesFilter` helper.
   *
   *  Distinct from `alliesCannotBlock`, which names one group and no
   *  capacity (docs/crypt-wave-1.md §3). */
  cannotBeBlockedBy?: {
    kinds?: MinionKind[];
    maxCapacity?: number;
    /** "Vampires with capacity 8 OR MORE cannot attempt to block the
     *  bearer" (The Signet of King Saul) — the mirror of `maxCapacity`,
     *  and read through `capacityOf` for the same reason. */
    minCapacity?: number;
    /** "Toreador and Toreador antitribu cannot block this minion" (Cloak
     *  of the Abalone) — a clan bar. A list, because the printed clause
     *  names a clan and its antitribu, which are two registry names. */
    clans?: string[];
  };
  /** Applies to the bearer's actions (an ally's own +1 stealth). */
  stealth?: number;
  /** Persistent bonus to the bearer's bleed amount (Heart of the City). */
  bleed?: number;
  /** The bearer cannot attempt bleeds or political actions (Shock Troops). */
  cannotBleed?: boolean;
  cannotActPolitical?: boolean;
  /** The bearer cannot commit diablerie (Alastor). */
  cannotDiablerie?: boolean;
  /** "Minions opposing <bearer> in combat cannot play cards that require
   *  Necromancy [nec] or Blood Sorcery [tha]" (Ferox ADV) — read live by
   *  `bannedInCombat`, the one reader of combat card bans.
   *  docs/ash-heap-abilities-design.md §3 */
  opposingCombatDisciplineBan?: string[];
  /** Burn this equipment if the continued action is blocked again (Ambulance). */
  burnIfActionBlockedAgain?: boolean;
  /** Pathos counters are burned during the controller's unlock phase;
   *  the retainer is removed from the game at zero (Ambrosius). */
  pathos?: boolean;
  /** "The bearer gets +N hunt" (Aaron's Feeding Razor) — the BEARER's own
   *  static, as against the `PermanentAura` `hunt`, which radiates onto
   *  other minions ("Sabbat vampires you control get +1 hunt"). Both are
   *  folded by `huntAmountFor`. */
  hunt?: number;
  /** "+N bleed AGAINST YOUR PREY" (Tier of Souls) — read in
   *  `currentBleed` against `preyOf(bearer.controller)`, the simpler
   *  direction of the `bleedAuraAgainst` question.
   *  docs/action-attachments-design.md §3 */
  bleedAgainstPrey?: number;
  /** "+N bleed against the burned vampire's controller" (Draught of the
   *  Soul): read in `currentBleed` against the Methuselah recorded on the
   *  entry (`againstSeat`) when the card was put on the bearer. */
  bleedAgainstRecordedSeat?: number;
  /** "Assamites get +N bleed against you" (Hafsa): a printed drawback that
   *  favours every vampire of that clan bleeding the bearer's controller,
   *  while the bearer is ready. Read by `bleedAuraAgainst`. */
  clanBleedsController?: { clan: string; amount: number };
  /** "Gains 1 blood after you use a master phase action to put a master
   *  Discipline card on him" (Basir) — read where the master resolves. */
  bloodOnOwnDisciplineMaster?: number;
  /** "If the attached minion is BLOCKED, they burn N blood or life before
   *  block resolution" (Phantasmagoria superior). Not `blockCosts` (paid
   *  by the blocker to attempt) and not `notBlockPenalties` (paid for
   *  declining) — the bearer pays for having been blocked, at the moment
   *  p. 25 puts block resolution. docs/action-attachments-design.md §6 */
  blockedToll?: { amount: number; payWith: "blood" | "bloodOrLife" };
  /** "If this vampire is blocked, the BLOCKING MINION'S CONTROLLER burns N
   *  pool before block resolution" (Terrifying Visage; the same sentence is
   *  printed on the crypt card Aelswith, The Irresistible).
   *
   *  A sibling of `blockedToll` rather than a `payer` field on it: the
   *  timing is identical, but the payer is the OTHER side and the currency
   *  is pool, which `payWith: "blood" | "bloodOrLife"` — a union about a
   *  minion paying — cannot express.
   *
   *  Paid on a SUCCESSFUL block only ("if this vampire is blocked"), so it
   *  is not the block tax, which `blockCosts` charges to *attempt*. A
   *  Methuselah who cannot afford it pays what they have: the card names a
   *  penalty, not a price, so it never bars the block.
   *  docs/path-cards-design.md §3 */
  blockedPoolToll?: { amount: number };
  /** "If bearer blocks an action, the acting minion burns N blood or life
   *  (before combat begins, if any)" (Banshee Ironwail). */
  blockActorBurn?: number;
  /** "…If that action is BLOCKED, burn this card" (Malajit Chandramouli)
   *  — burned at the same moment as the tolls above, and only if it was
   *  SPENT: the card is locked to use it, so a locked one is a used one.
   *  An untouched retainer is not paid for a block it did not answer.
   *  docs/retainer-prices-design.md §2 */
  burnIfEmployerBlocked?: boolean;
  /** Votes the bearer casts from an attached card rather than from a
   *  title — "a unique Independent title worth 2 votes" (Saulot's Guiding
   *  Wisdom). `TITLE_VOTES` is a fixed map over the eleven printed titles
   *  and this is none of them, so the votes come from the card. A vampire
   *  with these and NO title is still a vote source.
   *  docs/outside-combat-design.md §4 */
  votes?: number;
  /** "While this Anarch is Toreador …, they get +1 vote during
   *  referendums THEY CALL" (Fee Stake: Boston, New York, Seattle) —
   *  scoped to the referendum's calling minion, which no
   *  `ConditionalStatic` can ask about because those are evaluated with
   *  no referendum in hand. docs/fee-stake-design.md §4
   *
   *  `perCounter`: "an additional vote for each counter on this card in
   *  referendums he or she calls" (Aura of Invincibility) — `amount` per
   *  counter on the entry, read at the count, so a counter added later
   *  counts at once. docs/referendum-outcomes-design.md §4.6 */
  votesWhenCalling?: { amount: number; bearerClan?: string[]; perCounter?: boolean;
    /** "+1 vote for each OTHER <title> you control" (Carter Vanderweyden). */
    perOtherControlled?: VampireTitle };
  /** "<This vampire> cannot cast votes or ballots against referendums called
   *  by a <title>" (Samira) — read where the polling options are built. */
  noVotesAgainstCallerTitles?: VampireTitle[];
  /** "Rescuing a non-Tremere vampire from torpor costs this Salubri -N
   *  blood, and if the action is successful the rescued vampire gains M
   *  blood" (Saulot's Healing Touch) — an action-cost modifier carried by
   *  a card in play. `notClan` is the exclusion the card names. */
  rescueDiscount?: { amount: number; notClan?: string; bonusBlood?: number; olderOnly?: boolean };
  /** Immunity to Frenzy cards only at this capacity or above (Blade of Enoch). */
  frenzyImmuneMinCapacity?: number;
  /** "Immune to Frenzy cards" (Sire's Index Finger). */
  frenzyImmune?: boolean;
  /** The minion named in the entry's `chosenMinion` cannot block the bearer
   *  (Incriminating Videotape). */
  chosenCannotBlock?: boolean;
  /** "Burn these counters if this card is moved" (Journal of Hrorsh). */
  countersBurnOnMove?: boolean;
  /** "The diablerizing vampire cannot take the Soul Gem". */
  notTakenInDiablerie?: boolean;
  /** "Rescuing <this vampire> from torpor costs N additional blood." */
  rescueSurcharge?: number;
  /** "<this vampire> must burn N blood to attempt to block (an older
   *  vampire)." */
  ownBlockToll?: { amount: number; olderOnly?: boolean };
  /** "…cannot rescue other vampires from torpor." */
  cannotRescue?: boolean;
  /** "If <this> goes into torpor, burn them." */
  burnOnTorpor?: boolean;
  /** "Burn N pool after <this> goes to torpor" — the controller, or each
   *  Methuselah. */
  torporPool?: { self?: number; all?: number };
  /** "discard N cards at random (draw up afterward)" on going to torpor. */
  torporDiscardRandom?: number;
  /** "The leave torpor action costs <this> N less blood." */
  leaveTorporDiscount?: number;
  /** "If <this> is blocked, they burn N blood before block resolution." */
  blockedSelfBurn?: { amount: number; olderBlockerOnly?: boolean; bleedOrPoliticalOnly?: boolean };
  /** "If an older vampire blocks <this>, their controller can look at your
   *  hand before block resolution." */
  olderBlockerSeesHand?: boolean;
  /** "Any ally or younger vampire who attempts to block <this> and fails
   *  burns N blood or life." */
  failedBlockBurn?: number;
  /** "Each Methuselah gets +X hand size, X = ready vampires with capacity
   *  above N he or she controls." */
  tableHandSizeAboveCapacity?: number;
  /** "While ready and your prey controls a ready <sect> vampire, your prey
   *  gets +N hand size." */
  preyHandSizeIfSect?: { sect: Sect; amount: number };
  /** "In combat with an ally or younger vampire, look at their controller's
   *  hand before range." */
  peekWeakerHand?: boolean;
  /** Persistent bonus to the bearer's printed combat strength
   *  (Preternatural Strength). */
  strength?: number;
  /** Retainer combat output: "inflicts N (R) damage on the opposing minion
   *  each round during normal strike resolution" — environmental damage,
   *  cannot be dodged (p. 31). Non-ranged applies at close range only. */
  combatRoundDamage?: { amount: number; ranged: boolean; onlyVsActing?: boolean };
  /** "If the employer blocks a directed action, they get 1 optional
   *  maneuver during the first round" (Corpse Balloon). */
  directedBlockManeuver?: boolean;
  /** "+N intercept during directed actions" (Corpse Balloon superior). */
  interceptDirected?: number;
  /** Mithraic Cultist. */
  mithraicCultist?: boolean;
  /** The retainer carrying this cannot be damaged by non-aggravated damage
   *  (Spiritual Protector). */
  retainerImmuneNonAggravated?: boolean;
  /** "Minions blocking or blocked by the employer cannot use equipment during
   *  the resulting combat." */
  blockCombatBarsFoeEquipment?: boolean;
  /** Neither combatant may end combat as a strike in the first round of the
   *  first block combat between vampires each turn (NSA Trio). */
  firstBlockCombatNoCombatEnds?: boolean;
  /** "While the bearer has X, they are considered to have it at superior"
   *  (Codex of the Damned). */
  disciplineRaise?: string;
  /** "Can play combat cards that require basic X as a vampire" - and no
   *  other card that requires a Discipline (Reanimated Corpse). */
  playsAsVampireCombatOnly?: boolean;
  /** "Can play NON-ALLY cards requiring basic X as a vampire" (Nocturn). */
  playsAsVampireNotAlly?: boolean;
  /** The recruiter may perform this recruit again this turn, 1 blood
   *  dearer each time (superior Nocturn). */
  repeatableRecruit?: boolean;
  /** "The employer gets N optional press(es) each combat" — credits that
   *  persist across rounds until spent (Dread Mastiff superior). */
  pressPerCombat?: number;
  /** An optional press when the opposing minion has this subtype. */
  pressPerCombatAgainstTag?: string;
  /** An optional press when the opposing minion is of this sect (Redline). */
  pressPerCombatAgainstSect?: Sect;
  /** "Burn this card if the vampire changes sects" (Redline): the bearer's
   *  sect was overridden to `Sect` and something has since moved it. */
  burnOnSectChange?: Sect;
  /** "1 optional press, ONLY USABLE TO CONTINUE COMBAT, each combat"
   *  (Righteous Blade) — the restricted sibling, spent before a general
   *  credit. docs/weapon-riders-design.md §4 */
  continuePressPerCombat?: number;
  /** Mandatory combat-long press, only to continue (Adrino). */
  mandatoryContinuePressPerCombat?: number;
  /** "The bearer gets 1 press (mandatory), only usable to continue combat
   *  during the first round" (Talbot's Chainsaw). Like the combat-long
   *  mandatory press, but the credit expires when the first round ends. */
  mandatoryFirstRoundContinuePress?: number;
  /** "1 optional press each combat, ONLY USABLE TO END COMBAT" (Qetu the
   *  Evil Doer) — the other restricted sibling. p. 32 gives a press two
   *  uses, continue or cancel a press to continue, so "to end" is exactly
   *  the second. docs/mummies-design.md §1 */
  endPressPerCombat?: number;
  /** "In combat with a \<clan\>, any damage he inflicts is AGGRAVATED"
   *  (Akhenaten). Read at the single place a strike becomes damage, so it
   *  reaches weapon strikes too — unlike `handStrikesAggravated`, which
   *  the card's "any damage" deliberately outruns.
   *  docs/mummies-design.md §4 */
  allDamageAggravatedVsClan?: string;
  /** "During your minion phase, \<this ally\> can unlock" (Tutu) — a
   *  free unlock offered once each of its controller's minion phases.
   *  docs/mummies-design.md §5 */
  unlockAtMinionPhase?: boolean;
  /** "While the employer is in combat, the opposing minion's controller
   *  plays with an OPEN HAND" (Owl Companion). Derived on read from the
   *  live combat frames — never stored, so it turns itself off whichever
   *  way the combat ended. docs/retainer-wave-design.md §1 */
  revealsOpposingHand?: boolean;
  /** "…the opposing minion's controller gets −N hand size" (Raptor
   *  superior). Same derivation, same reason. */
  opposingHandSizePenalty?: number;
  /** "If the action to employ this retainer is successful, unlock this
   *  vampire — during the next DISCARD PHASE (basic) or AFTER RESOLUTION
   *  of this action (superior)" (Feral Hound). A STATIC rather than a
   *  `retainerAbilities` field because it is the only per-MODE difference
   *  between the two, and mode statics already merge into the entry.
   *  docs/retainer-wave-design.md §3 */
  unlockEmployerAt?: "discardPhase" | "afterResolution";
  /** "The attached minion gets N optional maneuver(s) each combat"
   *  (Biothaumaturgic Experiment superior) — the maneuver sibling of
   *  `pressPerCombat`, granted at combat start. The aura already had this
   *  field (Brujah Debate radiates it); an attached card did not. */
  maneuverPerCombat?: number;
  /** "An optional maneuver or press each combat" (Ishtarri Warlord) — one
   *  credit, usable as either. */
  eitherPerCombat?: number;
  /** Mandatory additional strikes granted each round (Abomination). Uses the
   *  limited source slot automatically rather than offering a decline. */
  additionalStrikesPerRound?: number;
  /** "Minions in combat with the employer cannot strike: combat ends"
   *  (Dog Pack) — gates the opposing minion's combat-ends strikes.
   *
   *  The object form adds a filter on the opposing minion: "minions with
   *  ANY OF YOUR CORRUPTION COUNTERS in combat with Faruq cannot strike:
   *  combat ends". One field rather than two, because two fields for one
   *  idea is how `modifyVotes`/`restrictVotes` drifted apart.
   *  docs/crypt-wave-5.md §3 */
  opposingCannotCombatEnds?: boolean | { yourCorruption: true } | { clans: string[] };
  /** "X cannot strike: combat ends". */
  cannotStrikeCombatEnds?: boolean;
  /** Printed combat-start credits of a vampire ability. */
  combatGrants?: CombatGrant[];
  /** "+N damage with melee weapons / guns" — added to weapon strikes. */
  weaponDamageBonus?: Array<{ amount: number; melee?: boolean; gun?: boolean; longOnly?: boolean }>;
  /** "Strikes with melee weapons cannot be dodged". */
  meleeStrikesUndodgeable?: boolean;
  /** "Damage from their hand strikes is aggravated in combat with a <clan>". */
  handDamageAggravatedVsClans?: string[];
  /** "Damage X inflicts on <clan> is aggravated" — any damage. */
  allDamageAggravatedVsClans?: string[];
  /** "X cannot use presses to continue / to end combat". */
  cannotPressTo?: "continue" | "end";
  /** "The attached minion cannot press in combat" (Condemnation: Languid
   *  [DAI]) — both ways, unlike `cannotPressTo`. */
  cannotPress?: boolean;
  /** "Bleed actions cost the attached minion +N blood (allies cannot pay
   *  blood costs)" (Condemnation: Betrayed) — read through
   *  `bleedAnnounceTax`, so every bleed announcement and gate sees it. */
  bleedActionBloodTax?: number;
  /** "Can bleed your predator as a Ⓓ action" (Rafaele Giovanni): the turn
   *  menu offers a second basic bleed aimed at the predator. */
  bleedsPredator?: boolean;
  /** "Bleed actions … cost this minion an additional blood or life"
   *  (Greater Curse): like the above, but an ally pays in life. */
  bleedActionBloodOrLifeTax?: number;
  /** "…and the attached minion's controller burns the top card of their
   *  library during their unlock phase" (Condemnation: Betrayed [DAI]). */
  unlockBurnLibrary?: number;
  /** "During your influence phase, this vampire can burn N blood to unlock"
   *  (Concordance [DAI]) — offered to the bearer's controller as their
   *  influence phase begins, only while the bearer is locked, ready and
   *  holds the blood. docs/concordance-design.md */
  influenceUnlockForBlood?: number;
  /** "If the attached minion is blocked, their controller burns N pool
   *  before block resolution" (Condemnation: Doomed [DAI]) — the
   *  BLOCKED side's controller, the mirror of `blockedPoolToll`. */
  blockedOwnPoolBurn?: number;
  /** "…the attached vampire burns N blood after a referendum passes"
   *  (Condemnation: Mute [DAI]). */
  burnBloodAfterReferendumPass?: number;
  /** "Minions in combat with X cannot press to continue combat". */
  opposingCannotPressTo?: "continue" | "end";
  /** "X cannot use maneuvers to maneuver to long range". */
  cannotManeuverToLong?: boolean;
  /** "Minions opposing X in combat cannot use maneuvers to maneuver to
   *  close range", except those with one of these traits. */
  opposingCannotManeuverToClose?: { unlessTags: string[]; vampiresOnly?: boolean; whileBearerHas?: string };
  /** "A vampire burns N blood after using a press to continue combat
   *  with X". */
  foeContinuePressBurn?: number;
  /** "Any vampire blocking X burns N blood (before combat begins)". */
  blockerBloodBurn?: number;
  /** "When X successfully blocks, they gain N blood". */
  blockSuccessGain?: number;
  /** "After combat with X, the opposing minion burns N blood or life". */
  afterCombatFoeBurn?: number;
  /** "After X enters combat, they can gain N blood". */
  combatStartGain?: number;
  /** "Once each combat, after <this> successfully inflicts any damage on the
   *  opposing minion, put 1 corruption counter on that minion" (Elie
   *  Sansaricq) — the counter belongs to the bearer's controller. */
  corruptOnDamageInflicted?: boolean;
  /** "After <this> enters combat, discard 1 card at random" (Caique) — the
   *  bearer's controller discards from their own hand as the combat opens.
   *  `onlyBlockingOlder`: "If Padraic blocks an older vampire, discard 1
   *  card at random before range is determined" — only as the blocker of a
   *  vampire of greater capacity. */
  combatStartDiscard?: { count: number; onlyBlockingOlder?: boolean };
  /** "The vampire with this card treats aggravated damage done in combat as normal damage. Burn this card if the vampire goes to torpor" (Elemental Stoicism [FOR][obf]) — persistent until torpor burns it. Checked at damage resolution alongside round/combat treatAgg. */
  treatsAggravatedAsNormalInCombat?: boolean;
  /** "+1 capacity" (the Discipline master cards) — read through
   *  capacityOf(), never off the printed MinionState.capacity. */
  capacityBonus?: number;
  /** "If the prince is \<clan\>, his or her capacity increases by 1" (the
   *  Praxis Seizure riders) — `capacityBonus` with a condition on the
   *  BEARER's clan, read in `capacityOf` rather than folded at entry, since
   *  the card goes on whichever vampire called it.
   *  docs/title-riders-design.md §2 */
  capacityBonusIfClan?: { clan: string; amount: number };
  /** "This vampire is sterile" WHILE the card sits on them (Barrenness) —
   *  read through `isSterile()`, never written onto the bearer, so burning
   *  the card lifts it (unlike `becomesSterile`, which a clan change
   *  makes permanent). */
  makesBearerSterile?: boolean;
  /** "+1 level of Celerity [cel]" (the Discipline master cards) — the
   *  3-letter code; read through disciplinesOf(). */
  disciplineBoost?: string;
  /** "The vampire with this equipment HAS SUPERIOR Obfuscate [OBF]"
   *  (Changeling Skin Mask, Drum of Xipe Totec, Veneficorum Artum
   *  Sanguis) — a grant AT A LEVEL, which is not `disciplineBoost`: a
   *  boost is +1 step, so it leaves a vampire with no Obfuscate at BASIC,
   *  where these cards say superior outright. A floor, never a ceiling —
   *  a vampire who already prints superior keeps it, and the grant is not
   *  optional [RTR 19980707].
   *  docs/discipline-granting-equipment-design.md §1 */
  disciplineGrant?: { discipline: string; level: DisciplineLevel };
  /** Multiple simultaneous discipline floors from one permanent (Eye of Hazimel). */
  disciplineGrants?: Array<{ discipline: string; level: DisciplineLevel }>;
  /** "…burns N blood or life during their unlock phase". */
  bearerUnlockBurn?: number;
  /** "…takes N unpreventable environmental damage" in their unlock phase. */
  bearerUnlockEnvDamage?: number;
  /** "This minion cannot block" (Pentex™ Subversion) — a persistent
   *  restriction on the bearer, unlike the action-scoped
   *  `ActionFrame.blockRestrictions`. */
  cannotBlock?: boolean;
  /** "Vagabond Mystic cannot block VAMPIRES" — the same restriction keyed
   *  on what is ACTING, where `cannotBlock` is unconditional. One
   *  direction only: the bearer may still be blocked by anything.
   *  docs/cheap-tail-design.md §2 */
  cannotBlockKind?: "vampire" | "ally";
  /** "This vampire cannot block UNDIRECTED actions" (Kaymakli Barrier) —
   *  the same restriction keyed on the ACTION rather than on the actor, so
   *  it bars a bleed at the table's other end and leaves the bearer free to
   *  block what is aimed at their own Methuselah.
   *  docs/block-taxes-design.md §4 */
  cannotBlockUndirected?: boolean;
  /** "This minion cannot block YOUR minions" (Lesser Boon) — "your" is this
   *  card's controller, not the bearer's. docs/boons-design.md §2 */
  cannotBlockControllersMinions?: boolean;
  /** "Burn this card if you block this minion again" (Lesser Boon) — a
   *  successful block of the bearer by a minion this card's controller
   *  controls. §2 */
  burnIfBlockedByController?: boolean;
  /** "…or when this minion's controller has less than N pool" (Lesser
   *  Boon) — swept in `settle`, so it holds whichever way the pool moved. §2 */
  burnWhenBearerControllerPoolBelow?: number;
  /** "This vampire cannot bleed you" (Minor Boon) — "you" is this card's
   *  controller, and a redirect to them is barred too [PIB 20130711]. §4 */
  cannotBleedController?: boolean;
  /** "Burn this card if this vampire rescues a vampire you control from
   *  torpor" (Minor Boon). §4 */
  burnOnRescueOfController?: boolean;
  /** "DIRECTED actions cost this vampire an additional blood" (Kaymakli
   *  Barrier) — a surcharge on the bearer's own actions, charged at
   *  announcement beside the torpor tax, which is the one existing tax of
   *  this shape. §4 */
  directedActionBloodTax?: number;
  /** "…he or she may hunt by stealing 1 blood from another vampire as a Ⓓ
   *  action" (Legacy of Caine) — the bearer's steal hunt, without the
   *  Restricted Vitae condition. Once per turn, by `stealHuntTargets`. */
  legacyStealHunt?: boolean;
  /** "While the bearer is ready, this equipment cannot be moved or stolen"
   *  (Eye of Hazimel). Enforced where control changes and where the steal
   *  targets are listed. */
  untouchableWhileBearerReady?: boolean;
  /** "May be put on any minion if the controller changes. If the new
   *  controller has no minions, it is burned" [RTR 19960112] (Living
   *  Manse, Sacré-Cœur Cathedral). Read by `relocateLocquipments`. */
  relocatesOnControlChange?: boolean;
  /** "Other Methuselahs\' actions targeting this vampire cost an additional
   *  blood" (Chanjelin Ward). Carried by the TARGET and charged to the ACTOR
   *  when an action names this minion and its controller is another seat. */
  targetedActionBloodTax?: number;
  /** Other Methuselahs' actions targeting this minion cost +N pool (Alia). */
  targetedActionPoolTax?: number;
  /** "This vampire must burn 2 blood to attempt any action EXCEPT HUNTS AND
   *  ACTIONS TO ENTER COMBAT" (Enrage superior). Charged at announcement by
   *  the one helper all three announce paths call, and gated where the
   *  minion phase's options are built: a vampire who cannot pay is not
   *  offered the action [ANK 20180327].
   *  docs/bearer-rush-grants-design.md §3 */
  actionToll?: {
    blood: number;
    exempt: Array<"hunt" | "enterCombat">;
    /** "OTHER non-hunt actions cost her an additional blood" (Black Annis):
     *  the action this very card grants pays no toll. */
    exemptOwnGrant?: boolean;
  };
  /** "Burn this card after resolving this vampire's action" (Enrage
   *  superior) — the BEARER's next action, whatever its outcome, and never
   *  the action that put the card in play. */
  burnAfterBearerAction?: boolean;
  /** "The vampire with this card burns 1 additional blood for each bleeding
   *  action he or she successfully performs (after resolving the action)"
   *  (The Damned). Read on the actor when the action resolves. */
  bleedSuccessBloodBurn?: number;
  /** "Any damage this vampire inflicts on allies is reduced to 0" (Memories
   *  of Mortality). Read on the striking minion when a packet is queued. */
  allyDamageZeroed?: boolean;
  /** "Burn this card at the end of this turn" (Enrage inferior, Bloodlust)
   *  — swept once as the turn ends. */
  burnAtEndOfTurn?: boolean;
  /** "Burn this card at the end of YOUR NEXT turn" (Bestow Vigor): the card
   *  is put in play during its controller's turn, so the end of THAT turn
   *  only arms it (`burnArmed`) and the end of the controller's following
   *  turn burns it. docs/borrowed-combat-discipline-design.md */
  burnAtEndOfOwnNextTurn?: boolean;
  burnArmed?: boolean;
  /** "May play combat cards that require <Discipline> as a vampire with
   *  BASIC <Discipline>" (Bestow Vigor, Leech, Putrescent Servitude): a
   *  borrowed basic level, never a real one [LSJ 19980303] — see
   *  `unborrowedDisciplinesOf`. Combat cards only, one missing discipline of
   *  a multi-discipline card at most [LSJ 20011217], never superior
   *  [ANK 20180111]. */
  borrowedCombatDiscipline?: string;
  /** "This ally is considered a ghoul and not a mortal" (Ghouled). */
  makesGhoul?: boolean;
  /** "Once each combat, this ally can play a strike card that requires basic
   *  <Discipline> as a vampire" (Ghouled): a borrowed basic level, strike
   *  cards only, one per combat. docs/ghouled-design.md */
  ghoulStrikeDiscipline?: string;
  /** "Each CHOSEN minion gets an optional press each combat" (Bloodlust) —
   *  a seat-level card naming its minions in `chosenMinions`, summed when
   *  a combat begins beside `pressPerCombat`. */
  chosenPressPerCombat?: number;
  /** "The chosen minions inflict +N damage with melee weapons" (Blessing of
   *  the Name) — a seat-level card naming its minions in `chosenMinions`,
   *  read where a weapon strike becomes damage. */
  chosenMeleeDamage?: number;
  /** "The chosen minions have +N intercept" (Blessing of the Name) — the
   *  seat-level sibling of `chosenIntercept`, read from `chosenMinions`. */
  chosenMinionsIntercept?: number;
  /** "The attached vampire must burn 1 additional blood to announce a bleed
   *  action (if it is not canceled as played) AGAINST YOU" (Tainted Vitae)
   *  — "you" is this card's CONTROLLER, not the bearer's. Read through
   *  `bleedAnnounceTax` at every bleed announcement and every bleed's
   *  affordability gate. docs/hunt-success-design.md §3 */
  bleedAgainstControllerBloodTax?: number;
  /** "During this vampire's minion phase, he or she MUST HUNT, even if at
   *  capacity" (XTC-Laced Blood) — read through `mustHunt`, beside p. 19's
   *  hungry vampire. §4 */
  mustHunt?: boolean;
  /** "Vampires cannot hunt unless they must hunt. Vampires who must hunt can
   *  steal 1 blood from a younger vampire as a Ⓓ hunt action" (Restricted
   *  Vitae) — both clauses, table-wide, from one play area. §5 */
  huntingRestricted?: boolean;
  /** "While it is not this minion's turn, using an effect to unlock this
   *  minion or to allow this minion to block as if unlocked costs an
   *  additional pool" (Burden the Mind) — paid by whoever USES the effect,
   *  which is not the bearer's controller. §5 */
  unlockEffectPoolTax?: number;
  /** "The vampire with this card DOES NOT UNLOCK AS NORMAL" (Detection) —
   *  the persistent, bearer-keyed form of `skipNextUnlock`, read through
   *  `unlockSuppressed` like every other version of this clause.
   *  docs/pay-to-unlock-design.md §2 */
  bearerDoesNotUnlock?: boolean;
  /** "Burn this card during THEIR unlock phase" (Serpent's Numbing Kiss
   *  [PRE][SER]) — "their" is the BEARER's, which is not the same phase as
   *  `burnAtControllerUnlock`'s when the card sits on an opponent's minion.
   *  Read in the unlock sweep itself, so no handler has to be registered
   *  for a card that only exists as a combat rider. */
  burnAtBearerUnlock?: boolean;
  /** "\<Clan\> DO NOT UNLOCK AS NORMAL" (Children of Osiris) — the same
   *  clause aimed at a clan across the whole table, from one Methuselah's
   *  play area. §2 */
  clanDoesNotUnlock?: string;
  /** "This vampire cannot cast votes or ballots" (Detection) — the
   *  persistent form of `MinionState.expelledThisTurn`, which is one turn
   *  long. §4 */
  cannotCastVotes?: boolean;
  /** The Eternal Mask: the card's `chosenMinion` is forgotten the moment
   *  that vampire leaves play, so a vampire that was burned and later came
   *  back is NOT the chosen one any more [LSJ 20040726, ANK 20191031]. */
  chosenForgottenOnLeave?: boolean;
  /** "This vampire may not cast votes or ballots during a referendum to call
   *  a blood hunt on THIS VAMPIRE" (The Hunt Club) — the same bar as
   *  `cannotCastVotes`, live in exactly one referendum. Read where the
   *  referendum frame is in hand, never folded into a vote count.
   *  docs/blood-hunt-answers-design.md §3 */
  cannotCastVotesInOwnBloodHunt?: boolean;
  /** "This vampire DOES NOT LOCK for blocking a vampire the same age or
   *  younger" (Atonement) — an exemption from the lock a block costs (p. 25),
   *  carried by a card on the BLOCKER and conditional on who they blocked.
   *  docs/lock-as-price-design.md §3 */
  noLockForBlocking?: { sameAgeOrYounger?: boolean; allies?: boolean; maxCapacity?: number };
  /** "When a vampire you control blocks a \<sect\> vampire, you may lock
   *  THIS CARD instead of locking the blocking vampire" (Elysium: Sforzesco
   *  Castle) — the same price, paid by a card. §2 */
  lockInsteadOfBlocker?: { sect: Sect };
  /** "No more BOONS can be put in play" (Blood Trade) — read by the play
   *  gate against the card's own `boon` keyword, so the bar exists whether
   *  or not a boon is in the pool today.
   *  docs/blood-and-gear-design.md §5 */
  barsBoons?: boolean;
  /** "Allies and younger vampires get −1 intercept against this Anarch"
   *  (Stolen Police Cruiser) — a PERSISTENT penalty carried by a card on
   *  the ACTING minion, so it holds for every action they take. The
   *  action-scoped twin is `ActionInterceptModified.filter`, and both
   *  read one helper. docs/opposing-statics-design.md §1 */
  opposingInterceptPenalty?: { amount: number; kinds?: MinionKind[]; younger?: boolean; bearerSect?: Sect };
  /** "Vampires attempting to block the attached vampire burn 1 blood"
   *  (Archon) — the persistent twin of `ActionFrame.blockCosts`, keyed on
   *  the bearer rather than on one action. docs/opposing-statics-design.md §2 */
  /** A card in play that becomes a vampire only while attempting to block
   *  an action directed at its controller (Unleash Hell's Fury). */
  pseudoBlocker?: {
    capacity: number;
    intercept: number;
    infernal?: boolean;
    successDamage: { amount: number; aggravated: boolean };
    burnOnSuccess: boolean;
  };
  blockToll?: {
    amount: number;
    payWith: "blood" | "bloodOrLife";
    /** Restrict the toll to the printed kind of blocker, e.g. vampires. */
    kinds?: MinionKind[];
    /** "CAMARILLA vampires must burn 1 blood…" (Hafsa). */
    sect?: Sect;
    /** Only vampires younger than the acting bearer pay (Mithras). */
    youngerOnly?: boolean;
    /** "Allies and younger vampires" (Transcendent Laibon). */
    alliesToo?: boolean;
    /** "Vampires with capacity less than 7 must burn a blood" (Redcap Wilder). */
    maxCapacity?: number;
    /** "Minions with 1 or more of YOUR corruption counters must burn 1
     *  blood or life to attempt to block Sergio" — the toll falls only on
     *  a blocker the card's controller has corrupted.
     *  docs/crypt-wave-5.md §3 */
    yourCorruption?: boolean;
    /** LSJ 19970707 (Camarilla Exemplary / Archon): a short-blooded
     *  vampire may still attempt the block and burns only what it has. */
    burnWhatYouCan?: boolean;
  };
  /** "\<Clan\> get +N strength in combat with \<this vampire\>" (Kevin
   *  Jackson) — a bonus the BEARER hands to whoever is fighting them, the
   *  mirror of every other combat static here. Read by
   *  `opposingGrantedStrength` off the live frame
   *  (docs/crypt-wave-3.md §1). */
  opposingStrengthBonus?: { amount: number; clan?: string; titled?: boolean; notSect?: Sect; older?: boolean };
  /** "\<This vampire\> cannot be contested; if a second one would enter
   *  play, burn the first" (Jimmy Dunn). docs/crypt-drawbacks-design.md */
  burnsPriorCopy?: boolean;
  /** "\<This vampire\> cannot receive any title" (Lena Rowe). */
  noTitle?: boolean;
  /** "\<This vampire\> gets +2 votes when casting votes AGAINST BLOOD HUNT
   *  referendums" (Jason Newberry). Unlike every other vote static, this
   *  one depends on which WAY the vote is being cast — a direction chosen
   *  at cast time — so it is applied per option rather than folded into
   *  the vampire's single vote count. docs/crypt-wave-6.md §1 */
  voteBonus?: {
    amount: number;
    direction?: "for" | "against";
    variant?: "political" | "bloodHunt";
  };
  /** "Vampires must burn 1 blood to cast votes and ballots AGAINST
   *  referendums called by \<this vampire\>" (Alexander Silverson) — a
   *  toll carried by the CALLING minion, paid by each voter to cast. The
   *  block-tax shape one frame over: it gates the option as well as being
   *  charged, and a voter who cannot pay simply cannot vote that way.
   *  docs/crypt-wave-6.md §2 */
  voteTollAgainst?: { blood: number; youngerOnly?: boolean };
  /** "If you control a LOCKED MINION, \<this vampire\> must bleed with +N
   *  bleed as a Ⓓ action unless she must hunt" (Elen Kamjian). Read in
   *  two places that must agree — the mandatory-action gate in
   *  `minionPhaseOptions` and the `+N` in `currentBleed` — because the
   *  compulsion and the bonus are one sentence, and a bonus that applied
   *  when she was free would be inventing text.
   *  docs/crypt-wave-7.md §2 */
  mustBleed?: { bonus: number; whileControlsLocked?: boolean };
  /** "Minions must burn the top card of their library to attempt to block
   *  \<tagged\> allies" (Parijat) — a block toll radiated at the whole
   *  table, in a third currency. docs/crypt-wave-7.md §6 */
  globalBlockToll?: { payWith: "libraryCard"; actorTags: string[] };
  /** "While \<this vampire\> is ready, ZOMBIES (allies and retainers) you
   *  recruit or employ get +1 starting life" (Ashur-uballit). Read at the
   *  entry path, where the life is computed — and it raises the minion's
   *  `capacity` too, because for an ally that field IS the printed
   *  starting life (p. 11, "a reference, not a cap"), so bumping one
   *  without the other would have `drainOverCapacity` burn the point
   *  back off immediately. docs/crypt-wave-6.md §4 */
  recruitLifeBonus?: { amount: number; tag: string };
  /** "Inflicts +N damage with RANGED strikes (even at close range)"
   *  (Noluthando). The parenthetical describes existing behaviour — a
   *  ranged strike already works at close range — so the only new thing
   *  is the bonus (docs/crypt-wave-3.md §4). */
  rangedDamageBonus?: number;
  /** "…or steals 1 additional blood or life with ranged strikes" (The
   *  Dracon): the steal half of the same clause. */
  rangedStealBonus?: number;
  /** "A minion opposing <this> cannot strike: dodge during the first round
   *  of combat" (Gabi). */
  opposingNoDodgeFirstRound?: boolean;
  /** "…strikes with first strike in combat with a younger vampire". */
  firstStrikeVsYounger?: boolean;
  /** "…strikes with a gun with first strike". */
  firstStrikeWithGun?: boolean;
  /** "Damaging strikes made by <this> … inflict +N damage", against
   *  non-mortal allies or with strike cards requiring a Discipline. */
  strikeBonus?: Array<{ amount: number; vsNonMortalAlly?: boolean; requiresDiscipline?: string[] }>;
  /** Immune: damage from these is not inflicted, preventable or not. */
  immuneDamageFrom?: Array<"ally" | "retainer" | "baali">;
  /** "Blood hunts cannot be called on the attached vampire" (Archon). */
  noBloodHunt?: boolean;
  /** "If <this vampire> is diablerized, no blood hunt can be called." */
  noBloodHuntIfDiablerized?: boolean;
  /** "Damage from this vampire's hand strikes is aggravated" — printed
   *  and permanent, unlike the round and combat flags. */
  handStrikesAlwaysAggravated?: boolean;
  /** "<This vampire> cannot block older / titled / non-Camarilla
   *  vampires". Every filter present must match the ACTING minion. */
  cannotBlockActors?: { minCapacity?: number; older?: boolean; titled?: boolean; titles?: VampireTitle[]; notSect?: Sect; clans?: string[];
    /** "WHILE <this vampire> HAS NO TITLE, …" (João Bilé) — a condition on
     *  the would-be blocker, read at every check. */
    whileUntitled?: boolean };
  /** "If you control a ready <title>, blood hunts cannot be called on X". */
  noBloodHuntIfControl?: VampireTitle[];
  /** "X can never have more than N intercept". */
  interceptCap?: number;
  /** "Vampires of capacity N or less controlled by your prey or predator
   *  get -M stealth while X is ready and unlocked". */
  neighbourStealthPenalty?: { maxCapacity: number; amount: number };
  /** "While X is ready, you get +1 hand size for each location you control". */
  handSizePerLocation?: number;
  /** "<Clan> cannot cast votes or ballots in referendums called by X". */
  callerBansVoters?: { clans: string[]; otherMethuselahsOnly?: boolean };
  /** "Any vampire casting votes or ballots against a referendum called by
   *  X burns N blood once results are tallied" (Hartmut Stover). */
  againstVotersBurn?: number;
  /** "Methuselahs casting (including controlling a minion casting) votes or
   *  ballots against a referendum called by X burn N pool once results are
   *  tallied" (Marcos Belegrad). Once per Methuselah. */
  againstVoterSeatsBurnPool?: number;
  /** A card in play: every minion of this clan gets this much stealth (Loup). */
  clanStealth?: { clan: string; amount: number };
  /** "While Tryphosa is ready, any Malkavian's bleed actions cost 1
   *  additional blood and get +1 stealth." The blood is part of the action's
   *  cost: paid at resolution, only on success [PIB 20121031]. */
  clanBleedToll?: { clan: string; blood: number; stealth: number };
  /** "Your vampires' votes are doubled when results are tallied, and other
   *  multipliers may not be played on your vampires" (Orlando Oriundus). */
  doublesOwnVampireVotes?: boolean;
  /** "When Ira plays a card that requires Auspex, you may draw an additional
   *  card" — the bearer's handler hears `onBearerCardFrame`. */
  drawsOnDisciplinePlay?: string;
  /** "Burn this card … after a <clan> performs a successful action" (Loup). */
  burnAfterClanSuccess?: string;
  /** "If a card named X you play is canceled, you can move that card from
   *  your ash heap to your library" (Victor Donaldson). */
  recoverCanceledCard?: string;
  /** "When you burn the Edge for a vote, you gain N additional votes". */
  ownerEdgeVoteBonus?: number;
  /** "If you burn a political action card for a vote, you get +N vote". */
  ownerCardVoteBonus?: number;
  /** "Younger Tremere cannot block <this vampire>" — each entry is a
   *  conjunction read against the BLOCKER. `names` are printed names. */
  blockerBars?: Array<{ younger?: boolean; clans?: string[]; names?: string[] }>;
  /** "Titled vampires get +1 intercept when attempting to block him",
   *  "younger Sabbat vampires get −1 intercept against her". Signed;
   *  each entry is a conjunction read against the blocking vampire. */
  blockerInterceptMods?: Array<{ amount: number; clans?: string[]; sect?: Sect; titled?: boolean; younger?: boolean; actionKinds?: ActionKind[] }>;
  /** "Your prey plays with an OPEN HAND" (Revelations superior) — a
   *  seat-level card in play, read by `openHandsFor` alongside Owl
   *  Companion's combat-scoped version. Structural and continuous, which
   *  is what masking is good at; it is the *momentary* reveal of
   *  Revelations' basic mode that the phase-6 "who has looked at this
   *  card" gap is about. docs/last-buildable-design.md §2 */
  opensPreyHand?: boolean;
  /** "This minion cannot be the target of other Methuselahs' actions"
   *  (Secure Haven). A bleed targets a SEAT, not a minion, so a haven
   *  does not stop bleeds — that falls out of the model.
   *  docs/granted-bleed-and-target-costs-design.md §3 */
  untargetableByOthers?: boolean;
  /** "Other Methuselahs cannot play master cards targeting" the bearer
   *  (Mimir). Narrower than `untargetableByOthers`: only MASTER cards are
   *  barred, actions are not [PIB 20131013]. */
  mastersCannotTargetByOthers?: boolean;
  /** "Allies cannot block this Anarch" (Libertas) — the PERSISTENT form
   *  of `ActionFrame.blockRestrictions.noAllies`, keyed on the bearer
   *  rather than on one action, so it covers every action they take.
   *  docs/play-cost-design.md §5 */
  alliesCannotBlock?: boolean;
  /** "Minions WITHOUT Auspex [aus] cannot perform actions directed at
   *  this vampire" (Shadow Cloak) — `untargetableByOthers` with a
   *  discipline escape hatch, read through `disciplinesOf` so a granted
   *  level counts. docs/after-resolution-design.md §5 */
  untargetableExceptDiscipline?: string;
}

/** "Instead of <X> as normal, burn 1 counter from this card"
 *  (docs/counter-sinks-design.md): the Capuchin pays for replacement
 *  draws, Touch of Oblivion pays to keep a minion locked. The counter is
 *  spent *in place of* the thing, and the card burns when it runs out. */
export interface PermanentCounterSink {
  instead: "replacement" | "unlock";
  /** "Burn this card if it has no counters." */
  burnWhenEmpty?: boolean;
}

/** Counters on a card in play that may pay another card's cost
 *  (docs/cost-sources-design.md): "Ravnos you control can use those
 *  counters to pay some or all of the blood cost of action cards they
 *  play". Denormalized at entry like `statics`, so neither the option
 *  enumeration nor the payment needs a registry lookup. */
export interface PermanentCostSource {
  pays: Array<"blood" | "pool">;
  /** Which card type it pays for — "action" is card type Action, not
   *  "anything played as an action" (equipment is its own type). */
  for: "action" | "equipment";
  /** "Ravnos you control can use those counters…" */
  clan?: string;
  /** "An Anarch you control can use those counters…" */
  sect?: Sect;
  /** "…can lock this location to use those counters": it must be
   *  unlocked to be used, and spending locks it. */
  locks?: boolean;
  /** "If this location has no counters, burn it." */
  burnWhenEmpty?: boolean;
  /** "You can lock this location to reduce the cost of an action card … by
   *  1 blood" (The Line) — a source that pays a FIXED amount from nowhere
   *  rather than from counters. Present means "this much, every use"; the
   *  counters are neither read nor spent, and `locks` is what limits it.
   *  docs/stealable-locations-design.md §2 */
  flat?: number;
}

/** Statics a card in play radiates onto *other* minions rather than its
 *  bearer: "Gangrel you control get +1 strength" (Gangrel Revel),
 *  "Assamites get +1 stealth when bleeding" (The Khabar: Community).
 *  Denormalized at entry like `statics`, so derived values never need the
 *  registry. */
export interface PermanentAura {
  /** "Black Hand vampires get +1 stealth" (Watchtower: The Wolves Feed). */
  blackHand?: boolean;
  /** Signed stealth on EVERY action the minion announces. */
  stealth?: number;
  /** "Tremere get +1 stealth during actions requiring Blood Sorcery". */
  disciplineStealth?: { discipline: string; amount: number };
  /** Signed stealth on the basic hunt action alone (Strained Vitae Supply). */
  defaultHuntStealth?: number;
  /** The bonus is multiplied by the number of cards of this name attached to
   *  the minion it reaches ("+X stealth where X is the number of Aye",
   *  Guinea-Bissau Carnival). */
  perAttached?: string;
  /** Whose minions it reaches: only the card's controller's, or every
   *  Methuselah's ("Gangrel **you control**" vs a bare "Assamites"). */
  scope: "controller" | "global";
  clan?: string;
  /** Reaches only minions carrying this tag ("werewolves you control",
   *  Jacob Fermor). */
  tag?: string;
  /** "While <this> is ready": the aura is off while its bearer is not. */
  whileBearerReady?: boolean;
  /** With `clan`: also reaches allies carrying this tag ("All Kiasyd and
   *  changeling allies get +1 bleed", Song of Pan). */
  orAllyTag?: string;
  sect?: Sect;
  /** "**Titled** Brujah get +1 bleed and +1 vote" (New Carthage) — the
   *  aura must not turn an untitled vampire into a vote source.
   *  docs/politics-locations-design.md §2 */
  /** "Each NON-TITLED <clan> you control gets..." (Foundation Exhibit). */
  untitledOnly?: boolean;
  titledOnly?: boolean;
  /** "PRIMOGEN cannot attempt political actions and get one less vote"
   *  (Beyond Reproach) — ONE named title, where `titledOnly` is any of
   *  them. docs/table-referendums-design.md §2 */
  title?: VampireTitle;
  /** "…cannot attempt political actions" — the political sibling of
   *  `cannotHunt`: an aura that takes an ACTION KIND away rather than
   *  modifying it. docs/table-referendums-design.md §2 */
  cannotActPolitical?: boolean;
  /** "WHILE YOUR PREY CONTROLS A VAMPIRE IN TORPOR, vampires you control
   *  get +1 bleed" (Raising the Portcullis) — the first aura whose
   *  condition reads ANOTHER seat's board. Derived on every read, like
   *  the combat-scoped retainer statics, so nothing has to notice when it
   *  stops being true. docs/opposing-statics-design.md §3 */
  whilePreyHasTorporVampire?: boolean;
  /** "…get +1 vote" / "Ventrue get −1 vote" (New Carthage) — a global
   *  vote static, folded into the per-minion count in `pollingOptions`
   *  and CLAMPED AT ZERO there: a negative never becomes votes against. */
  votes?: number;
  /** Persistent bonus to printed combat strength. */
  strength?: number;
  /** "+N stealth when bleeding" — applies only to bleed actions. */
  bleedStealth?: number;
  /** Persistent bonus to bleed amount ("Ravnos get +1 bleed"). */
  bleed?: number;
  /** "…and do not hunt as normal" (Week of Nightmares) — the hunt action
   *  is simply not offered to them. */
  cannotHunt?: boolean;
  /** "Sabbat vampires you control get +1 hunt" (The Hungry Coyote) — the
   *  positive sibling of `cannotHunt`, read by `huntAmountFor`.
   *  docs/blood-locations-design.md §4 */
  hunt?: number;
  /** "Sabbat vampires get −1 stealth DURING HUNT ACTIONS" (Festivo dello
   *  Estinto) — the hunt sibling of `bleedStealth`, signed, and read in the
   *  same place. docs/hunt-payouts-design.md §3 */
  huntStealth?: number;
  /** "Sabbat vampires successfully hunting gain enough blood from the blood
   *  bank to REACH FULL CAPACITY" (Festivo dello Estinto) — not a bigger
   *  `hunt` bonus but a different answer to the same question, so it is
   *  folded by `huntAmountFor` rather than added to it.
   *  docs/hunt-payouts-design.md §3 */
  huntFill?: boolean;
  /** "Any minion attempting a political action gets -1 stealth" (The
   *  Malkavian Seven Miseries). */
  politicalStealth?: number;
  /** "…and N optional maneuver(s) each combat" (Brujah Debate) — credits
   *  granted at combat start, persisting until spent. */
  maneuverPerCombat?: number;
  /** "Vampires with capacity N or less…" — an upper bound to go with the
   *  clan/sect filters (Aranthebes). */
  maxCapacity?: number;
  /** "…get -N bleed against you": applies only when the bleed's target is
   *  this card's controller (Aranthebes). */
  bleedAgainstController?: number;
  /** "While <this card> is unlocked, …" — the aura is live only while the
   *  card in play is unlocked (Aranthebes). */
  requiresUnlocked?: boolean;
}

/** A card in play: a seat-level permanent (location, most masters) or a
 *  card attached to a minion (equipment, retainers, Blood Doll). Statics
 *  and tags are denormalized from the handler at entry so derived values
 *  never need the registry. */
export interface PermanentInPlay {
  /** The `extraBleed` static has been used for this card. */
  extraBleedSpent?: boolean;
  /** "Once each action" (Trophy: Domain). */
  usedOnAction?: string;
  /** Turns skipped under First Tradition: The Masquerade. */
  skips?: number;
  /** Abilities lost for this combat (Olid Loa): the statics to give back. */
  silenced?: PermanentStatics;
  /** `silenced` was set by Midget's table-wide bar, which lifts when Midget
   *  stops acting and fighting (not only at the end of a combat). */
  silencedByMidget?: boolean;
  /** Who gained pool for holding this card (High Museum of Art). */
  heldBy?: SeatId;
  /** The minion this card picked this turn (Joseph Pander). */
  turnPick?: { turn: number; minion: MinionId };
  /** Minions this card has already unlocked this turn (British Museum). */
  unlockedThisTurn?: { turn: number; minions: MinionId[] };
  /** Minions this card will unlock as the minion phase ends (Code of Samiel). */
  pendingUnlocks?: MinionId[];
  /** Damage was inflicted with this weapon; a soul counter is due at the
   *  end of the round (The Crimson Sentinel). */
  soulHit?: boolean;
  card: CardInstance;
  /** Who controls this card in play (p. 16): the Methuselah who played it
   *  — "even if it is played on a card controlled by another Methuselah",
   *  so an attached master is NOT controlled by the minion's controller.
   *  Optional: defaults to the seat/bearer holding it. */
  controller?: SeatId;
  /** Whose card it is (p. 16); burned cards go to the owner's ash heap. */
  owner?: SeatId;
  locked: boolean;
  /** The combat round this card entered play, when it entered play DURING
   *  a combat at all. "Not usable the round it is put in play" (Molotov
   *  Cocktail) is a question about the CARD's age, which no existing
   *  field could answer: `cf.round` alone gives the combat's age, and a
   *  card that arrives in round 3 has to know it.
   *  docs/armed-mid-combat-design.md §2 */
  attachedRound?: number;
  /** The minion who played the card onto its bearer. */
  playedBy?: MinionId;
  /** "During X, do Y" latch — one use per phase (p. 16); reset at unlock. */
  /** The action during which this weapon was put out of play (Dagger). */
  setAside?: string;
  /** Descent into Darkness: the vampire (or ally) this card put OUT OF PLAY,
   *  held whole — blood, counters and every card on it travel with it. The
   *  card itself "remains in play" as a seat permanent of the minion's
   *  permanent controller [LSJ 20040526]. `unlock` is the [OBT] version
   *  (the vampire returns unlocked). docs/descent-into-darkness-design.md */
  descended?: { minion: MinionState; unlock: boolean };
  usedThisPhase: boolean;
  /** "…with two Ⓓ actions" (Quincy): the targets the first of the two has
   *  succeeded against, and the turn it did. Targets gone from play are
   *  simply never offered again. docs/two-action-burn-design.md */
  halfDone?: Record<MinionId, number>;
  /** This card does not unlock during its next unlock phase (House of Sorrow). */
  skipNextUnlock?: boolean;
  /** The same latch per printed clause, for a card with clauses in more
   *  than one phase: clause index → "turn:window" it was last used in. */
  actLatch?: Record<string, string>;
  /** How many times this phase, for the rare card that allows more than
   *  one ("…and, if you control a ready baron, ANOTHER ready Anarch you
   *  control can gain 1 blood as well" — Carfax Abbey). Reset beside
   *  `usedThisPhase`, which is deliberately left a boolean: every other
   *  latch in the engine means exactly one.
   *  docs/blood-locations-design.md §3 */
  phaseUses?: number;
  /** "Once each turn …" latch (the archetypes) — cleared on TurnBegan,
   *  beside `grantedActionUses`. Set when the benefit is TAKEN, so
   *  declining an optional offer does not spend the turn's use. Optional:
   *  undefined reads as false, leaving existing fixtures untouched. */
  usedThisTurn?: boolean;
  /** "Once each combat" for the card lying on a Shadow Court Satyr: kept on
   *  the entry, not the combat frame, because the `torpor` window opens
   *  after the frame has gone. Cleared when a combat starts. */
  usedInLastCombat?: boolean;
  /** "Once each game …" latch (Qadir al-Asmai). Never cleared. */
  usedThisGame?: boolean;
  /** Absimiliard's Army: turnNumber of this seat's one ghoul creation per
   *  unlock phase. Each Methuselah has an independent allowance. */
  absimiliardUses?: Partial<Record<SeatId, number>>;
  statics: PermanentStatics;
  tags: string[];
  /** Statics this card radiates onto other minions (Gangrel Revel). */
  aura?: PermanentAura;
  /** The same, for a card printing MORE THAN ONE aura clause with
   *  different filters ("Titled Brujah get +1 bleed and +1 vote. Ventrue
   *  get −1 vote" — New Carthage). Additive with `aura` rather than
   *  replacing it: migrating the singular field would have rewritten an
   *  event, an applier and a dozen specs to serve one card.
   *  docs/politics-locations-design.md §2 */
  auras?: PermanentAura[];
  /** Counters here may pay another card's cost (Ravnos Carnival/Cache,
   *  docs/cost-sources-design.md). */
  costSource?: PermanentCostSource;
  /** "Instead of X as normal, burn 1 counter from this card" (Visit from
   *  the Capuchin, Touch of Oblivion). */
  counterSink?: PermanentCounterSink;
  /** "The <named> minion does not unlock as normal" for as long as this
   *  card is in play (Toreador Grand Ball). The one-shot form is
   *  MinionState.skipNextUnlock. */
  preventsUnlock?: MinionId;
  /** "That minion's non-bleed actions cannot be blocked" (Toreador Grand
   *  Ball) while this card is in play. */
  unblockable?: { minion: MinionId; exceptBleed?: boolean };
  /** "The chosen vampire" — an answer to a ChoiceFrame that a later
   *  clause on the same card reads back (The Rack). */
  chosen?: MinionId;
  /** What `chosen` was when it was chosen (clan, controller): a contract
   *  still answers (The Black Throne, PIB 20150512) after the chosen vampire
   *  has left play and can no longer be read. */
  chosenWas?: { clan: string | null; controller: SeatId };
  /** The Blood Brother circle selected for Achilles' Heel. */
  circle?: string;
  /** "Choose a location" — the CARD answer of the same kind (Guard Duty).
   *  docs/master-intercept-design.md §4 */
  chosenCard?: CardInstanceId;
  /** Whether this card was unlocked when its controller's turn began —
   *  written by the unlock sweep before it unlocks anything ("if Club
   *  Zombie is unlocked at the start of your turn"). */
  unlockedAtTurnStart?: boolean;
  /** Retainers only: life counters from the blood bank (p. 22). A retainer
   *  whose life reaches 0 is burned (p. 31–32). */
  life?: number;
  /** Printed starting life of the version that entered play (retainers). */
  startingLife?: number;
  /** Generic counters sitting on the card (Dreams of the Sphinx, Powerbase,
   *  the many bespoke counter cards). Distinct from `life`/blood — a plain
   *  tally the card's own rules accumulate and spend. */
  counters?: number;
  /** "A minion cannot perform *each action* via the same copy of a card in
   *  play more than once each turn, even if they unlock" (p. 20) — the
   *  limit is per minion, per granted action, per copy, so one seat-level
   *  card granting an action to several minions is spent once per minion
   *  (docs/granted-actions-design.md §4.3). Recorded at announcement;
   *  reset for every entry each turn. */
  grantedActionUses?: Array<{ minion: MinionId; key: string }>;
  /** The engine's own record of the same rule: who performed which of this
   *  copy's actions this turn (`LegalOption.actionKey`, "" for the only one).
   *  docs/once-per-turn-actions-design.md */
  performedActions?: Array<{ minion: MinionId; key: string }>;
  /** Cards moved OUT OF PLAY onto this card — neither hand, nor library,
   *  nor in play (Black Market Cache, Shilmulo Tarot, Fleshforge
   *  Chamber). The rulebook's own precedent for such a zone is a
   *  contested unique, "turned face down and out of play" (p. 14).
   *  docs/library-search-design.md §5 */
  stored?: CardInstance[];
  /** "During an action directed at the SAME Methuselah" (Shadow Cast) —
   *  the seat the action that placed this card was directed at. Kept for
   *  singleton readers and old saves; `againstSeats` is the complete set.
   *  docs/after-resolution-design.md §5 */
  againstSeat?: SeatId;
  /** The complete Methuselah target set of the action that placed this card
   *  (Marked Path / Shadow Cast). Includes the bearer’s controller when the
   *  action targeted them too; LSJ 20100527 is applied when sets are compared.
   *  docs/directed-target-sets-design.md §3 */
  againstSeats?: SeatId[];
  /** "Give pool to a Methuselah with no pool to keep them in the game"
   *  (Life Boon) — the Methuselah who owes this card's controller: whose
   *  unlock phases it may steal from, and whose next victory point it
   *  takes. docs/victory-points-design.md §4 */
  boonTarget?: SeatId;
  /** The Methuselah this card's controller OWES — the reverse of
   *  `boonTarget`: "the high bidder may steal up to 2 pool from you"
   *  (Extremis Boon). docs/boons-design.md §5 */
  boonCreditor?: SeatId;
  /** A minion this card is ABOUT but is not attached to (Slaughtering the
   *  Herd sits on the predator's vampire and feeds — and dies with — the
   *  vampire that played it). docs/taking-actions-design.md §6 */
  linkedMinion?: MinionId;
  /** The vampire in the UNCONTROLLED REGION this card names — "choose a
   *  younger Gangrel in your uncontrolled region" (Gather), "the controller
   *  chooses a vampire in his or her uncontrolled region" (Tomb of Rameses
   *  III). Its own field rather than `linkedMinion`, because that one names
   *  a minion IN PLAY and every reader of it assumes so.
   *  docs/uncontrolled-graduation-design.md §2 */
  linkedUncontrolled?: MinionId;
  /** The vampire a seat-level card was played ABOUT — "choose a vampire and
   *  put this card in play" (Distant Friend). Its own field rather than
   *  `linkedMinion`, which a card put in play by an action already spends on
   *  the ACTOR. docs/vote-changing-design.md §1 */
  chosenMinion?: MinionId;
  /** The minions a seat-level card CHOSE, plural — "choose X minions and put
   *  this card in play" (Bloodlust). Picked before the action is announced
   *  (p. 25) and written down as the card arrives.
   *  docs/bearer-rush-grants-design.md §3 */
  chosenMinions?: MinionId[];
  /** "Put N pathos counters on that equipment. During your unlock phase,
   *  burn 1 pathos counter … Remove the equipment from the game if it has
   *  no pathos counters" (Grasp the Ghostly). `seat` is whose unlock phase
   *  burns them; it rides with the entry if the equipment changes bearer. */
  pathos?: { seat: SeatId; counters: number };
  /** Face up (public) or face down — the owner may look at them at any
   *  time, nobody else may (Shilmulo Tarot). Masked in `redactFor`. */
  storedFaceUp?: boolean;
  /** "…that Methuselah ignores this effect until the end of the game"
   *  (Recalled to the Founder). A per-seat exemption from this card's own
   *  recurring effect, kept ON THE CARD rather than on the seat: it is
   *  this copy's clause, and a second copy must not inherit it.
   *  docs/gehenna-unlock-design.md §4 */
  exemptSeats?: SeatId[];
}

/** A face-down-ish crypt card sitting in the uncontrolled region with the
 *  pool counters invested in it so far (p. 35). Counters may exceed
 *  capacity; the excess drains only when the vampire enters play. */
export interface UncontrolledEntry {
  card: MinionState;
  counters: number;
}

/**
 * One copy of a unique card, held face down and out of play while its
 * control is contested (p. 17).
 *
 * The whole object is kept, not just its name, because a contest ends by
 * the card coming BACK — "the card is unlocked and turned face up during
 * your next unlock phase" — with everything that was on it. Yielding
 * burns it, and "any cards or counters stacked on the yielded card are
 * also burned", which is what keeping the object whole makes possible.
 */
export interface ContestedCard {
  card: CardInstance;
  /** A card in play: a location, an equipment, a retainer, a master. */
  permanent?: PermanentInPlay;
  /** A minion: a crypt card, or a unique ally. Held whole — blood,
   *  counters and every attached card travel with it. */
  minion?: MinionState;
  /** The minion an attached permanent came off, so it goes back where it
   *  was. A bearer who is gone by then leaves the card nowhere to return
   *  to, and it is burned (§5). */
  bearer?: MinionId;
  /** The title this card was granting when it went face down (Praxis
   *  Seizure, Regent). Held so winning the contest restores it: the
   *  bearer loses the title while the card is out of play (p. 17,
   *  "out of play"), and a contest can be won turns later. */
  title?: VampireTitle;
  /** Set when this card contests another card of a different name. */
  contestKey?: string;
}

export interface SeatState {
  id: SeatId;
  pool: number;
  minions: MinionState[];
  /** Uncontrolled region (p. 15): vampires being influenced into play. */
  uncontrolled: UncontrolledEntry[];
  /** Remaining crypt draw pile (top = index 0). */
  crypt: MinionState[];
  hand: CardInstance[];
  /** Face-down draw pile; cards played from hand are replaced from here
   *  (p. 7). Empty library just means no more replacement. */
  library: CardInstance[];
  /** The discard pile (p. 16). Cards that are BURNED or DISCARDED go to
   *  their OWNER's ash heap — not their controller's — and it "can be
   *  examined by any Methuselah at any time", so it is the one fully
   *  public zone in the game. Optional so existing fixtures and saved
   *  command logs are untouched (the `idSeq` precedent).
   *  docs/ash-heap-design.md */
  ashHeap?: CardInstance[];
  /**
   * Cards this Methuselah holds in a CONTEST (p. 17).
   *
   * "For the duration of the contest, all of the contested cards are
   * turned face down and are OUT OF PLAY." Out of play is taken at its
   * word: the card is moved out of `permanents` / `minions` entirely, so
   * no derived read, enumerator or hook has to learn to skip it. A flag
   * left in place would have meant teaching several dozen sites a new
   * rule, and one of them being missed reads exactly like a card that
   * legitimately does nothing.
   *
   * Optional, the `ashHeap`/`idSeq` precedent: every existing fixture and
   * saved command log is untouched. docs/contested-design.md §2
   */
  contested?: ContestedCard[];
  /**
   * This Methuselah has announced a withdrawal and it is still on track
   * (p. 38, "Withdrawing from the Game").
   *
   * Announced in your unlock phase once your library is exhausted and you
   * begin a turn with less than a full hand. It succeeds at your NEXT
   * unlock phase provided that, in between, none of your minions entered
   * combat, none of your minions lost or spent blood, and you lost or
   * spent no pool. Any one of those clears the flag — "the withdrawal
   * fails if you lose a single blood or pool counter, EVEN IF you also
   * gain enough to make up for the loss", which is why this is a latch
   * tripped by the loss rather than a comparison of totals.
   */
  withdrawing?: boolean;
  /** "+N transfers at the start of your next influence phase" (The
   *  Capuchin) — held until that phase is granted, then cleared. */
  nextInfluenceTransfers?: number;
  /** "…lose all transfers during his or her next influence phase"
   *  (Leandro) — held until that phase begins. */
  loseNextTransfers?: boolean;
  ousted: boolean;
  victoryPoints: number;
  /** The turn number on which this seat last RECEIVED a victory point —
   *  "a Methuselah who has received a victory point since your last turn"
   *  (Lextalionis). A receipt, not a balance: a point later spent on
   *  Gambit Accepted was still received. docs/victory-points-design.md §2 */
  lastVictoryPointTurn?: number;
  /** The turn number of this seat's most recent turn that has ENDED —
   *  "since your last turn means between the end of your last turn and
   *  now" [LSJ 20020429]. Absent until the seat's first turn ends. */
  lastTurnEnded?: number;
  /** Cards awaiting "do not replace until your next unlock phase". */
  delayedDraws: number;
  /** "Do not replace until your next DISCARD phase" (Mirror Walk) —
   *  flushed as that phase opens, before the discard-down check, which
   *  reproduces p. 49's "a hand size of 6 until your discard phase"
   *  without modelling hand size. docs/end-action-design.md §6 */
  delayedDrawsDiscard?: number;
  /** "…not replaced until the master phase" (Nightmares upon Nightmares). */
  delayedDrawsMaster?: number;
  /** Pool still owed to the blood bank, 1 of it paid in each of this
   *  seat's discard phases — "Methuselahs may be credited up to 5 pool on
   *  the bid: winner pays 1 pool toward his or her debt during his or her
   *  discard phase until the debt is repaid" (Temptation of Greater Power).
   *  On the SEAT because the card that made it is in the ash heap.
   *  docs/auctions-design.md §4 */
  poolDebt?: number;
  /** Action keys no minion of this seat may perform again this turn
   *  ("minions controlled by the acting Methuselah cannot perform the
   *  same political action again this turn" — Delaying Tactics). Cleared
   *  on TurnBegan. docs/end-action-design.md §4 */
  cannotRepeat?: string[];
  /** An out-of-turn master card was played; it consumes a master phase
   *  action from this seat's next master phase (p. 8). */
  outOfTurnMasterUsed: boolean;
  /** Master phase actions booked for this seat's NEXT master phase ("at
   *  the start of their next master phase", Wash). Read and cleared as it
   *  opens. docs/out-of-turn-cancels-design.md §6 */
  masterActionsNext?: number;
  /** Deploy the Hand. */
  targetCounter?: boolean;
  /** Who successfully bled this Methuselah, and for how much (Retribution). */
  bledBy?: Array<{ minion: MinionId; amount: number; turn: number }>;
  /** "A Methuselah may play only one Research in a game". */
  researched?: boolean;
  /** The turn this seat last played Hanging Fermata. */
  fermataTurn?: number;
  /** Brinksmanship: this withdrawal must succeed or the seat is ousted. */
  forcedWithdrawal?: boolean;
  /** Ousted at the next check whatever the pool (Brinksmanship). */
  doomed?: boolean;
  /** Sabbat Threat: never more than two. */
  threatCounters?: number;
  /** Replacements held until the running minion phase ends (Semsith). */
  heldMinionDraws?: number;
  /** "…hand size is one card smaller until his or her next unlock phase"
   *  (Babalawo Alafin). Cleared as this seat's unlock phase begins. */
  handSizeUntilUnlock?: number;
  /** "+1 hand size until the end of the game" (Benjamin Rose's referendum). */
  handSizeGained?: number;
  /** Which of those held replacements may instead take the played card back
   *  from the ash heap (Steely Tenacity) [LSJ 20100527]. */
  heldSelfRedraws?: { cardId: CardInstanceId; name: string }[];
  /** Name of the card whose replacement draw is being made right now
   *  (Development: "when drawing to replace this card"). */
  replacingCard?: string;
  /** An out-of-turn TRIFLE resolved: "they gain a master phase action in
   *  their next master phase" (p. 9) — and that gain is the phase's one
   *  trifle gain. */
  trifleNextMaster?: boolean;
  /** "Each Methuselah CAN CHOOSE a ready vampire they control" (Ancient
   *  Influence, Reins of Power) — this seat's answer, held only between the
   *  choices and the payout that reads them ALL, then deleted. `null` is the
   *  real answer "nobody"; absent means "not asked yet", and the difference is
   *  what tells the payout it is the last one.
   *  docs/once-in-a-game-design.md §2 */
  referendumVampireChoice?: MinionId | null;
  /** Seat-level cards in play (locations and other masters). */
  permanents: PermanentInPlay[];
  /**
   * Owner decision (§9.4): the game never skips a player, even when their
   * only option is Pass — unless this per-seat setting is toggled on.
   * Honored by the runner layer (nextDecision), never by the engine core.
   */
  autoPassWhenOnlyPass: boolean;
  /**
   * WHAT THIS METHUSELAH BROUGHT TO THE TABLE — the deck's composition,
   * one entry per copy, fixed at the deal and never changed afterwards.
   *
   * Owner ruling, 2026-09-06: "The AI should know what cards they have in
   * their deck, their hand, and whatever is out on the table and is
   * face-up." That is what a real player knows, because they built the
   * deck — and it is the missing half of the hidden-information model,
   * which until now could say what you may not SEE but had no way to say
   * what you already KNOW.
   *
   * IT IS COMPOSITION, NEVER ORDER. p. 14 keeps the library face down
   * even from its owner ("you may not read your own deck"), and that
   * stays true: `library` is still masked to everyone. Knowing what is in
   * the deck and what has already been drawn tells you what REMAINS, and
   * a player at a table can do exactly that arithmetic.
   *
   * Optional — a scenario snapshot has no decklist, and every existing
   * fixture and saved log is untouched (the `idSeq` precedent).
   * docs/ai-v2-design.md §6
   */
  deckList?: { crypt: string[]; library: string[] };
  /**
   * What is STILL IN this seat's own two piles, as sorted names.
   *
   * Added by `redactFor` for the seat itself and for nobody else; never
   * present in the real game state, and never written by the engine.
   *
   * SORTED IN THE REDACTION, deliberately. The piles themselves are face
   * down to everyone including their owner (p. 14), and what a player
   * legitimately knows is composition and never order — so the sort is
   * not presentation, it is the redaction: sorting here means the real
   * order never crosses the wire to a guest's client at all, where
   * sorting in the UI would ship it and merely decline to draw it.
   *
   * `deckList` is what they BROUGHT; this is what is left.
   */
  ownPiles?: { crypt: string[]; library: string[] };
  /** Play-cost modifiers this Methuselah is holding that belong to no
   *  frame and no card in play — "burn this retainer to reduce the cost
   *  of the next \<card\> you play" (Szlachta Assistant). Optional, so
   *  every existing fixture and saved log is untouched.
   *  docs/retainer-wave-design.md §4 */
  playCostMods?: PlayCostMod[];
  /** "Give the next X actions minions you control perform this turn +1
   *  stealth" (Veil the Legions superior) — a bank of charges, one spent
   *  per action this seat announces, cleared on TurnBegan ("this turn").
   *  A counter rather than a list of specific actions: spent one per
   *  action it is the same rule, and it serialises and replays.
   *  docs/other-vampire-modifiers-design.md */
  stealthCharges?: number;
  /**
   * "The next referendum a vampire you control calls passes
   * automatically" — armed by a card, consumed by the first qualifying
   * referendum push, so a second one polls normally.
   *
   * The RECORD carries the granting card's conditions, because they
   * differ per card and the engine must not hold any of them: Día de los
   * Muertos says "a SABBAT vampire … on this turn"
   * (`{ sect: "sabbat", thisTurnOnly: true }`), Cryptic Rider says "this
   * turn" with no sect, Malkavian Rider Clause says neither and therefore
   * waits. It was a plain boolean with the Sabbat test written into the
   * consumption site, which made the card's rule the mechanism's.
   * docs/referendum-riders-design.md §3
   */
  autoPassReferendum?: {
    /** The caller's sect must match, when the granting card names one. */
    sect?: Sect;
    /** "…on this turn" — cleared on `TurnBegan` beside `stealthCharges`.
     *  Absent means the grant waits however long it takes. */
    thisTurnOnly?: boolean;
  };
  /** Card names this seat has played at superior this turn, for "only one
   *  <card> can be played at superior each turn" (Veil the Legions). */
  superiorPlaysThisTurn?: string[];
  /** Per-card-name uses during this seat's current unlock phase, for a
   *  limit across COPIES that can burn themselves as they reach it ("You
   *  can burn counters from no more than two Split the Veil cards each
   *  unlock phase"). Keyed by the turn number, so the count resets on the
   *  seat's next turn even when the copy that used it has left play. */
  unlockPhaseCardUses?: Record<string, { turn: number; count: number }>;
}

// ---------------------------------------------------------------------------
// Events — past-tense facts, the only mutations (§7)
// ---------------------------------------------------------------------------

/** A conditional component of an action-scoped intercept modifier. Unlike a
 *  bleed modifier's snapshot bonus, this is re-read against the live board:
 *  Protection Racket's extra intercept comes and goes with the actor's title
 *  [ANK 20190416]. Kept structurally identical to the card spec's
 *  ModifierCondition without making the engine import card code. */
export type InterceptCondition =
  | { kind: "selfClan"; clan: string }
  | { kind: "selfTitled" }
  | { kind: "actingTitled" }
  | { kind: "targetPoolAtMost"; value: number }
  | { kind: "actingSmall"; capacity: number }
  | { kind: "actingSect"; sect: Sect }
  | { kind: "actingCorrupted" };

/** A live conditional component of an action-scoped bleed modifier.
 *  Foreshadowing Destruction's +3 appears and disappears with the current
 *  target's pool, and occupies the limited slot only while it contributes
 *  [PIB 20110817] [RTR 20191031] [ANK 20211019-2]. */
export type BleedCondition = { kind: "targetPoolAtMost"; value: number };

export type GameEvent =
  | { type: "TurnBegan"; seat: SeatId; turnNumber: number }
  /** `cardTypes` is the printed type line of the card that announced this
   *  action, when one did — the only thing that tells a "recruit"/"employ"
   *  action apart from any other `cardEffect` (conditional statics §2).
   *  Optional, so existing fixtures and saved logs are untouched. */
  /** `targetMinion` is optional (the `idSeq` precedent, so every existing
   *  fixture and saved log is untouched) and rides on the EVENT rather
   *  than being read off the frame, because the frame is not pushed until
   *  after this is emitted — which is exactly the trap Evan Klein's
   *  announce-time hook would have fallen into. docs/crypt-wave-7.md §1 */
  /** `cardName` is the CARD THE ACTION IS, when it is one. Without it a
   *  card-driven action read as "V1 takes an action" and the log never
   *  said which — the commonest line in the game, saying the least
   *  (owner report). */
  | { type: "ActionAnnounced"; actionId: ActionId; actionKind: ActionKind; acting: MinionId; seat: SeatId; target: SeatId | null; directed: boolean; targetSeats?: SeatId[]; targetMinion?: MinionId | null; targetPermanent?: CardInstanceId | null; targetPermanents?: CardInstanceId[]; cardName?: string; cardTypes?: PlayCostCardType[]; cardTags?: string[]; cardDisciplines?: string[]; cardSects?: Sect[]; putsVampireInPlay?: boolean }
  /** Mask of a Thousand Faces: the SAME action continues with a new actor.
   *  The announcement remains historical; the frame carries the live actor. */
  | { type: "ActingMinionChanged"; actionId: ActionId; from: MinionId; to: MinionId }
  | {
      type: "CardPlayed";
      cardId: CardInstanceId;
      name: string;
      seat: SeatId;
      minion: MinionId | null;
      mode: DisciplineLevel | null;
      /** The discipline code the card was played with (e.g. "pot"), when
       *  it can be determined at play time. */
      discipline?: string;
      /** The target of the play, when known (e.g. the opposing minion in
       *  combat). */
      target?: string;
    }
  | { type: "CardResolved"; cardId: CardInstanceId; name: string; seat?: SeatId }
  | { type: "CardCanceled"; cardId: CardInstanceId; name: string }
  /** A game-long exception to the Blood Curse's diablerie restriction. */
  | { type: "BloodCurseDiablerieBarLifted"; clan: string }
  | { type: "CardDrawn"; seat: SeatId; cardId: CardInstanceId }
  /** A crypt card burned out of the crypt or the uncontrolled region
   *  without ever entering play. Any counters on it return to its
   *  controller's pool. */
  | { type: "UnseenVampireBurned"; seat: SeatId; minion: MinionId; from: "crypt" | "uncontrolled"; toBank?: boolean }
  /** "During your discard phase, draw 1 card, then discard 1 card"
   *  (André the Manipulator). */
  | { type: "DiscardPhaseDrawDiscard"; seat: SeatId; amount: number }
  /** "You must shuffle it afterwards" (p. 14) — emitted after EVERY
   *  search, including one that found nothing. */
  | { type: "LibraryShuffled"; seat: SeatId }
  /** "Move a card from your hand to the BOTTOM of your library" (Heart of
   *  Nizchetus). Not a discard: it never reaches the ash heap and draws
   *  no replacement. docs/cheap-tail-design.md §5 */
  | { type: "CardBuried"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** Privately move a hand card to the top of its owner's library. */
  | { type: "CardPlacedOnLibraryTop"; seat: SeatId; cardId: CardInstanceId }
  /** "Flip a coin" (Evan Klein) — the outcome, so a replay of the command
   *  log reproduces it without re-rolling. */
  | { type: "CoinFlipped"; minion: MinionId; tails: boolean }
  /** "REVEAL the top card of your library" (Gathii). Named, unlike
   *  `LibraryCardMoved`: revealing is exactly what makes it public. The
   *  card stays on top of the library. */
  | { type: "LibraryTopRevealed"; seat: SeatId; name: string }
  /** "Burn the top card of their library to attempt to block" (Parijat) —
   *  a block toll paid in cards rather than blood. The reducer finds the
   *  card by id, so it also carries a card found DEEPER in the library and
   *  burned (Repo Man's vehicle "burned without cost"). */
  | { type: "LibraryTopBurned"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** "Move a library card from your ash heap to the BOTTOM of your
   *  library" (Mora). The card has already left the ash heap by its own
   *  `CardLeftZone`; this puts it back into the deck. */
  | { type: "CardToLibraryBottom"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** "Look at and reorder the top N cards of your library" (Eulogio) —
   *  one card moved to a position WITHIN the library. Carries no name:
   *  the cards never leave the library and nothing is revealed to the
   *  table, so a log entry naming them would leak. */
  | { type: "LibraryCardMoved"; seat: SeatId; cardId: CardInstanceId; position: number }
  /** A card moved out of play onto a card in play (Black Market Cache,
   *  Shilmulo Tarot, Fleshforge Chamber). docs/library-search-design.md §5 */
  | {
      type: "CardStored";
      seat: SeatId;
      holder: CardInstanceId;
      cardId: CardInstanceId;
      name: string;
      /** `ashHeap` is the seat named by `from Seat` — a card taken from a
       *  PREY's ash heap leaves THEIR heap and lands on YOUR card
       *  (The Erciyes Fragments). */
      from: "library" | "hand" | "ashHeap";
      /** Whose pile the card came out of, when that is not `seat`. */
      fromSeat?: SeatId;
      faceUp: boolean;
    }
  /** A card moved from `seat`'s ash heap onto a VAMPIRE, face down and out
   *  of play (Echo of Harmonies). docs/echo-of-harmonies-design.md */
  | { type: "CardStoredOnMinion"; seat: SeatId; minion: MinionId; cardId: CardInstanceId; name: string }
  /** "…you can draw one of those cards instead" — a stored card taken
   *  into hand in place of a library draw. */
  | { type: "StoredCardDrawn"; seat: SeatId; holder: CardInstanceId; cardId: CardInstanceId }
  | { type: "CardDiscarded"; seat: SeatId; cardId: CardInstanceId }
  | { type: "BleedAmountModified"; actionId: ActionId; delta: number; source: string; limited: boolean; conditional?: { amount: number; when: BleedCondition } }
  | { type: "StealthModified"; actionId: ActionId; delta: number; source: string }
  | {
      type: "InterceptModified";
      actionId: ActionId;
      minion: MinionId;
      delta: number;
      source: string;
      conditional?: { amount: number; when: InterceptCondition };
    }
  | { type: "TargetChanged"; actionId: ActionId; from: SeatId; to: SeatId }
  | { type: "BlocksDeclined"; actionId: ActionId; seat: SeatId }
  | { type: "BlockDeclared"; actionId: ActionId; seat: SeatId; blocker: MinionId }
  | { type: "BlockSucceeded"; actionId: ActionId; blocker: MinionId }
  | { type: "BlockFailed"; actionId: ActionId; blocker: MinionId }
  /** The blocker WITHDREW rather than failed: a deliberate choice, and
   *  unlike a failure it neither locks them nor spends their chance to
   *  attempt again (Dawn Operation; p. 25 — only declining is final). */
  | { type: "BlockAttemptCancelled"; actionId: ActionId; blocker: MinionId }
  | { type: "MinionLocked"; minion: MinionId }
  /** Red List action: the chosen minion becomes a Red List minion. */
  | { type: "MinionRedListed"; minion: MinionId }
  | { type: "MinionRedListCleared"; minion: MinionId }
  | { type: "RedListMarked"; minion: MinionId }
  | { type: "StoredVampireRevived"; holder: CardInstanceId; cardId: CardInstanceId; controller: SeatId }
  | { type: "NextTurnSet"; seat: SeatId }
  | { type: "RedListHunt"; minion: MinionId }
  | { type: "TrophyAwarded"; cardId: CardInstanceId; to: MinionId; controller: SeatId; statics: PermanentStatics; tags: string[]; costSource?: PermanentCostSource }
  | { type: "TrophyWithdrawn"; cardId: CardInstanceId }
  | { type: "ThreatCounters"; seat: SeatId; count: number }
  | { type: "SeatsReordered"; order: SeatId[] }
  | { type: "TurnOrderReversed" }
  | { type: "TargetCounterSet"; seat: SeatId; on: boolean }
  /** A link counter tying a vampire to a Methuselah (Hexaped). */
  | { type: "LinkCounterGiven"; minion: MinionId; seat: SeatId }
  | { type: "MinionUnlocked"; minion: MinionId }
  | { type: "MinionWoke"; minion: MinionId; only?: string }
  /** `city` is the CITY THE TITLE IS TO ("Prince of Chicago"), and it is
   *  what makes the title contestable: `titleContestKey` keys prince,
   *  baron and archbishop on the city alone, so a granted title without
   *  one answers null and contests with nothing (p. 39, p. 41). */
  | { type: "TitleGranted"; minion: MinionId; title: VampireTitle; city?: string }
  /** The card that carried a title left play (docs/granted-rush-design.md
   *  §7) — a title held by a card does not outlive it. */
  | { type: "TitleLost"; minion: MinionId }
  /** An attached card moved from one minion to another (Regent's
   *  diablerie clause); `controller` is who controls it afterwards. */
  | { type: "PermanentMoved"; cardId: CardInstanceId; to: MinionId; controller: SeatId }
  | { type: "HuntingGroundUsed"; minion: MinionId }
  /** "+X stealth until the end of the turn" (Forest of Shadows). */
  | { type: "TurnStealthGained"; minion: MinionId; amount: number; source: string }
  | { type: "CorruptionChanged"; minion: MinionId; seat: SeatId; delta: number }
  /** A named counter on a minion changed (hostage, nightmare). */
  | { type: "MinionCountersChanged"; minion: MinionId; kind: string; delta: number }
  | { type: "BloodBurned"; minion: MinionId; amount: number }
  | { type: "BloodGained"; minion: MinionId; amount: number }
  | { type: "PoolBurned"; seat: SeatId; amount: number }
  | { type: "PoolGained"; seat: SeatId; amount: number }
  | { type: "EdgeTaken"; seat: SeatId }
  | { type: "ActionResolved"; actionId: ActionId; success: boolean }
  | { type: "MinionActionSucceeded"; minion: MinionId }
  /** "Continue the action as if unblocked" (Go-getter superior). A
   *  DISTINCT event rather than a second `ActionResolved` for the same
   *  actionId: the log is the record, one resolution really did happen and
   *  fail, and every fold that counts resolutions would double-count.
   *  docs/ledger-closeout.md §11 */
  | { type: "ActionContinued"; actionId: ActionId; acting: MinionId }
  /** "Minions get -1 intercept" (Unthinkable Humiliation superior) — an
   *  action-wide intercept change, as opposed to InterceptModified, which
   *  names one minion. Read by currentIntercept for every minion. */
  | {
      type: "ActionInterceptModified";
      actionId: ActionId;
      delta: number;
      source: string;
      /** "ALLIES get -1 intercept" (Obedient Flesh) — limits the change to
       *  one kind of minion. Absent = every minion. */
      appliesTo?: MinionKind;
      /** "Minions WITHOUT Necromancy or Obtenebration get -1 intercept"
       *  (Acheron Vortex) — a minion holding any of these is unaffected. */
      exemptDisciplines?: string[];
      /** "Allies AND YOUNGER VAMPIRES get −1 intercept" (Perfect Paragon
       *  superior) — two clauses, and the English "and" is a UNION of two
       *  sets, not an intersection: a minion qualifies by being one of
       *  `kinds` OR by being younger than `youngerThan`.
       *  docs/opposing-statics-design.md §1 */
      filter?: {
        kinds?: MinionKind[];
        youngerThan?: MinionId;
        capacityAtMost?: number;
        sects?: Sect[];
        corrupted?: boolean;
        /** Additional union arms: Dementation, mortal or mage. */
        disciplines?: string[];
        tags?: string[];
      };
    }
  /** "Minions must burn 1 blood to attempt to block this action" (Seeds of
   *  Terror, Where the Veil Thins, Unthinkable Humiliation). */
  | { type: "BlockCostImposed"; actionId: ActionId; amount: number; source: string }
  | { type: "CombatBegan"; acting: MinionId; opposing: MinionId }
  | { type: "CombatantReplaced"; from: MinionId; to: MinionId }
  | { type: "RangeSet"; range: Range }
  | { type: "StrikeChosen"; minion: MinionId; strike: string }
  | { type: "StrengthSet"; minion: MinionId; value: number }
  /** A combatant's strike strength moved because of `source` (a card or an
   *  action rider) — recorded so the screen can say where a +2 came from.
   *  Informational: nothing reads it to decide anything. */
  | { type: "CombatStrengthChanged"; minion: MinionId; delta: number; source: string }
  /** A card IN PLAY (equipment, ally, master, a vampire's card) used its
   *  ability. Emitted just before the effects it causes, so the screen can
   *  show who used what and what followed. Informational only. */
  | { type: "AbilityUsed"; cardId: CardInstanceId; name: string; seat: SeatId; minion: MinionId | null }
  /** The built-in maneuver (p. 29), as opposed to a maneuver CARD. */
  | { type: "ManeuverUsed"; seat: SeatId; minion: MinionId }
  | { type: "DamagePrevented"; minion: MinionId; amount: number; retainer?: CardInstanceId }
  | { type: "PressUsed"; seat: SeatId; toContinue: boolean }
  | { type: "PressGranted"; minion: MinionId }
  | { type: "DamageInflicted"; minion: MinionId; amount: number; source: MinionId | null; aggravated?: boolean }
  | { type: "DamageMended"; minion: MinionId; amount: number }
  | { type: "WentToTorpor"; minion: MinionId }
  | { type: "CombatEnded"; rounds: number }
  /** A public card's activated ability ends combat before range. */
  | { type: "CombatEndedByAbility"; seat: SeatId; source: string }
  /** A combat that NEVER HAPPENED — the block succeeded and a card
   *  replaced its second consequence (Clan Loyalty, Ghoul Escort, Blood
   *  Brother Ambush). Distinct from `CombatEnded` on purpose: End of
   *  Round does not run and no "after combat" rider fires, because there
   *  was no combat. docs/no-combat-design.md §1 */
  | { type: "CombatCancelled"; acting: MinionId; opposing: MinionId }
  | { type: "Ousted"; seat: SeatId }
  | { type: "VictoryPointGained"; seat: SeatId }
  /** "Lose 1 victory point" (Gambit Accepted) — the first card that spends
   *  one. docs/victory-points-design.md §3 */
  | { type: "VictoryPointLost"; seat: SeatId }
  /** A seat's pool debt is now `debt` (Temptation of Greater Power's credit,
   *  and each payment toward it). docs/auctions-design.md §4 */
  | { type: "PoolDebtChanged"; seat: SeatId; debt: number }
  | { type: "GameEnded"; winner: SeatId | null }
  /** A Methuselah announced their intent to withdraw (p. 38). */
  | { type: "WithdrawalAnnounced"; seat: SeatId }
  /** …and it did not hold: they lost blood or pool, or a minion of theirs
   *  entered combat. `why` is for the log, which is read in English. */
  | { type: "WithdrawalFailed"; seat: SeatId; why: string }
  /** …or it did. Worth 1 victory point, and the predator gets NOTHING —
   *  neither a victory point nor pool, unlike an oust (p. 38). */
  | { type: "Withdrew"; seat: SeatId }
  /**
   * One seat was SHOWN cards it does not own (Revelations' "look at your
   * prey's hand"). An event rather than a direct write, so the knowledge
   * replays with the command log like everything else — a loaded save
   * remembers exactly what the original game's player remembered.
   *
   * The log records that the look HAPPENED and which cards were seen; it
   * is not itself hidden information, because the only client that can
   * read a name out of it is the one that was shown the card.
   */
  | { type: "CardsRevealed"; to: SeatId; cards: CardInstanceId[] }
  /** Monocle of Clarity: the public question and its truthful yes/no answer. */
  | { type: "MonocleAnswered"; cardId: CardInstanceId; asker: SeatId; answerer: SeatId; question: string; answer: "yes" | "no" }
  // Influence phase (p. 35–36) and torpor transitions.
  | { type: "PermanentEnteredPlay"; seat: SeatId; cardId: CardInstanceId; name: string; attachedTo: MinionId | null; statics: PermanentStatics; tags: string[]; life?: number; startingLife?: number; counters?: number; aura?: PermanentAura; auras?: PermanentAura[]; costSource?: PermanentCostSource; counterSink?: PermanentCounterSink; controller?: SeatId; preventsUnlock?: MinionId; unblockable?: { minion: MinionId; exceptBleed?: boolean }; againstSeat?: SeatId; againstSeats?: SeatId[]; linkedMinion?: MinionId; chosenMinion?: MinionId; chosenMinions?: MinionId[]; uncontrolledSeat?: SeatId; owner?: SeatId; pathos?: { seat: SeatId; counters: number } }
  | { type: "CountersChanged"; cardId: CardInstanceId; delta: number }
  /** A card that stood in play as something else goes back to the ash heap
   *  as itself (Khazar's Diary wraith). */
  | { type: "RepresentedCardReturned"; seat: SeatId; cardId: CardInstanceId; name: string; crypt?: true; capacity?: number; burntVampire?: MinionState }
  /** `removed`: the card leaves play WITHOUT reaching the ash heap —
   *  "removed from the game … cannot be retrieved or affected in any way"
   *  (p. 16). Used for the self-attached card of a minion that is removed
   *  rather than burned; its equipment is still burned, which is what
   *  p. 16's own sentence says. docs/token-vampire-design.md §5 */
  | { type: "PermanentBurned"; cardId: CardInstanceId; name: string; removed?: boolean }
  /** A unique card goes face down and out of play, its control contested
   *  (p. 17). `minion` distinguishes a crypt card or unique ally, which
   *  leaves the ready region, from a card in play. */
  | {
      type: "ContestBegan";
      seat: SeatId;
      cardId: CardInstanceId;
      name: string;
      minion?: MinionId;
      bearer?: MinionId;
      /** The title the card was granting, carried so the event alone can
       *  rebuild the state on replay. */
      title?: VampireTitle;
      /** A contest of two DIFFERENT cards treated as one (Political Seizure). */
      contestKey?: string;
    }
  /** Political Seizure: the contested location passes, face up, to the
   *  Methuselah whose card was yielded against. */
  | { type: "ContestSeized"; from: SeatId; to: SeatId; cardId: CardInstanceId; name: string }
  /** "The cost to contest a card is 1 pool, which you pay during each of
   *  your unlock phases" — the pool itself moves via PoolBurned. */
  | { type: "ContestPaid"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** "A yielded card is burned. Any cards or counters stacked on the
   *  yielded card are also burned." */
  | { type: "ContestYielded"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** "If all other cards contesting your unique card are yielded, then the
   *  card is unlocked and turned face up during your next unlock phase." */
  | { type: "ContestWon"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** A vampire's unique title claim is contested (p. 18): they are
   *  "treated as if they have no title" until it resolves. */
  | { type: "TitleContested"; minion: MinionId; title: VampireTitle; city?: string }
  /** "The vampire yielding the title will now have no title and loses the
   *  benefits of the title for the remainder of the game." */
  | { type: "TitleYielded"; minion: MinionId; title: VampireTitle }
  /** A card in play shuffled back into a library (Aranthebes) — it leaves
   *  play and returns to its owner's library, which is then shuffled. */
  | { type: "PermanentShuffledIntoLibrary"; cardId: CardInstanceId; name: string; seat: SeatId }
  | { type: "PermanentLocked"; cardId: CardInstanceId }
  | { type: "PermanentUnlocked"; cardId: CardInstanceId }
  | { type: "PoolMovedToUncontrolled"; seat: SeatId; minion: MinionId }
  | { type: "CounterMovedToPool"; seat: SeatId; minion: MinionId; toBank?: boolean }
  | { type: "CryptCardDrawn"; seat: SeatId; minion: MinionId }
  /** An advanced/base pair merges during influence. The advanced card's
   *  stats replace the base's; controlled cards/counters stay and the
   *  uncontrolled card's other attachments/counters burn (rulebook p. 38). */
  | { type: "VampireMerged"; seat: SeatId; controlled: MinionId; uncontrolled: MinionId }
  /** A chosen crypt vampire leaves the crypt for the uncontrolled region
   *  (not the top card, unlike `CryptCardDrawn`). Summon History's
   *  "search your crypt … and put that vampire in play" goes through it,
   *  then `VampireEnteredPlay` with no blood. */
  | { type: "CryptCardSummoned"; seat: SeatId; minion: MinionId }
  /** A burnt vampire (`CardInstance.burntVampire`) leaves its owner's ash
   *  heap for the uncontrolled region — Summon History's ash-heap half. */
  | { type: "AshVampireSummoned"; seat: SeatId; cardId: CardInstanceId; from?: SeatId }
  /** "…you must shuffle it afterwards" (p. 14) — the crypt twin of
   *  `LibraryShuffled`, through the seeded RNG. */
  | { type: "CryptShuffled"; seat: SeatId }
  /** "…otherwise, move it to the BOTTOM of your crypt" (Family
   *  Gathering) — the crypt twin of `CardBuried`. The crypt is drawn from
   *  the FRONT (`shift`), so the bottom is `push`.
   *  docs/crypt-and-uncontrolled-design.md §1 */
  | { type: "CryptCardBuried"; seat: SeatId; minion: MinionId }
  /** "…remove a crypt card in your uncontrolled region from the game"
   *  (Wider View) — removal, not burning (p. 16), and the uncontrolled
   *  region's counterpart to `MinionRemovedFromGame`, which only knows
   *  about minions in PLAY. */
  | { type: "UncontrolledRemovedFromGame"; seat: SeatId; minion: MinionId; name: string }
  /** A circle chosen as a vampire enters, recorded before contesting. */
  | { type: "VampireCircleChosen"; seat: SeatId; minion: MinionId; circle: string }
  /** A Sabbat vampire without a Path burns 1 blood during its controller's
   *  influence phase to follow one of the four Sabbat Paths of Enlightenment
   *  (VEKN rulebook §6; docs/paths-of-enlightenment-design.md). */
  | { type: "VampireJoinedPath"; seat: SeatId; minion: MinionId; path: SabbatPath }
  | { type: "VampireEnteredPlay"; seat: SeatId; minion: MinionId; blood: number }
  /** "Those vampires must bleed" (Chain of Command): the vampires put in
   *  play by one play of the card form a group that owes a bleed each.
   *  docs/chain-of-command-design.md */
  | { type: "VampiresCommanded"; group: string; minions: MinionId[] }
  /** "When one of them bleeds successfully" — recorded on the whole group. */
  | { type: "CommandBleedSucceeded"; group: string }
  /** "Move them all to the bottom of your crypt" (Chain of Command): the
   *  vampire leaves play, its cards already burned, and joins the bottom of
   *  its owner's crypt. */
  | { type: "MinionReturnedToCryptBottom"; minion: MinionId }
  | { type: "MinionSectChanged"; minion: MinionId; sect: Sect; override?: "on" | "off" }
  /** "That vampire cannot act this turn." */
  | { type: "MinionBarredFromActing"; minion: MinionId }
  /** "…burn those counters to make them infernal" (Diabolic Lure). */
  | { type: "MinionBecameInfernal"; minion: MinionId }
  /** An uncontrolled vampire goes back to its crypt; its counters become
   *  pool (Kaymakli Nightmares). */
  | { type: "UncontrolledReturnedToCrypt"; seat: SeatId; minion: MinionId; toBank?: boolean }
  /** What the next predator earns for an oust (Political Flux); null once
   *  it has been paid. */
  | { type: "OustRewardSet"; amount: number | null }
  | { type: "LeftTorpor"; minion: MinionId }
  /** A vampire is going to torpor and a Minor Boon could still stop it
   *  (`MinionState.torporPending`). docs/boons-design.md §4 */
  | {
      type: "TorporPending";
      minion: MinionId;
      other: MinionId | null;
      by?: MinionId | null;
      rushBy?: MinionId | null;
    }
  /** "…to prevent that vampire from going to torpor" (Minor Boon). */
  | { type: "TorporPrevented"; minion: MinionId }
  // Action cards (phase 3).
  | { type: "CardBurned"; cardId: CardInstanceId; name: string; seat?: SeatId; crypt?: true; capacity?: number }
  /** A card moved into an ash heap (p. 16). Emitted alongside the event
   *  that caused it rather than folded into one, so the log still says
   *  WHY the card left where it was. docs/ash-heap-design.md §3 */
  | { type: "CardToAshHeap"; seat: SeatId; cardId: CardInstanceId; name: string; fromPlay?: true; controller?: SeatId; startingLife?: number }
  /** "Remove a card in an ash heap from the game" — it leaves the state
   *  entirely, because p. 16 says such a card cannot be retrieved or
   *  affected in any way. docs/ash-heap-design.md §4 */
  | { type: "CardRemovedFromGame"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** A card goes straight from an ash heap back to its owner's library
   *  (Waste Management Operation). docs/ash-heap-resource-design.md §3 */
  | {
      type: "AshHeapCardToLibrary";
      seat: SeatId;
      cardId: CardInstanceId;
      name: string;
      to: "top" | "bottom";
    }
  /** A card stored on a card in play goes back to its owner's library
   *  (Maabara). The library is face down even
   *  to its owner (p. 14), so WHERE it lands is the whole effect.
   *  docs/ash-heap-resource-design.md §3 */
  | {
      type: "StoredCardToLibrary";
      seat: SeatId;
      holder: CardInstanceId;
      cardId: CardInstanceId;
      name: string;
      to: "top" | "bottom";
    }
  /** A card leaves one of a Methuselah's out-of-play zones for somewhere
   *  the ordinary draw/discard events do not cover: back into play as a
   *  minion (Split the Veil), or onto a minion as a searched-out master
   *  (Waters of Duat, Childe of the Revolution). One event for all three
   *  zones, because a search reads all three at once and two near-identical
   *  events is how vocabulary drifts.
   *  docs/wraith-zombie-design.md §5, docs/token-vampire-design.md §6 */
  | {
      type: "CardLeftZone";
      seat: SeatId;
      cardId: CardInstanceId;
      name: string;
      zone: "library" | "hand" | "ashHeap";
    }
  /** A card retrieved from an ash heap back into its owner's hand
   *  (Garibaldi-Meucci Museum). docs/ash-heap-design.md §6 */
  | { type: "CardTakenFromAshHeap"; seat: SeatId; cardId: CardInstanceId }
  /** "Search your library for a \<type\> card, REVEAL IT and move it to
   *  your hand" (Dominica, Sakhar). Distinct from a draw: the card is
   *  named, it is revealed to the table, and the library is shuffled
   *  afterwards (p. 14). docs/crypt-wave-2.md §3 */
  | { type: "CardSearchedToHand"; seat: SeatId; cardId: CardInstanceId; name: string }
  /** A card set aside for an action goes back to its OWNER's hand rather
   *  than to the ash heap (Telepathic Vote Counting cancelling a
   *  referendum). docs/abstain-gate-design.md */
  | { type: "CardReturnedToHand"; cardId: CardInstanceId; name: string; seat: SeatId }
  /** "Force a vampire to abstain (this cancels their votes and ballots)". */
  | { type: "VampireAbstained"; actionId: ActionId; minion: MinionId; votesCancelled: number }
  /** A card turned this vampire's votes (Distant Friend, Kindred Coercion
   *  superior); `votesChanged` is how many already cast changed side. */
  | { type: "VotesChanged"; actionId: ActionId; minion: MinionId; inFavor: boolean; votesChanged: number }
  /** The referendum stopped without resolving — no result, no effects, and
   *  the calling card is NOT burned. Distinct from failing. */
  | { type: "ReferendumCancelled"; actionId: ActionId; cardName: string }
  /** "Cannot play reaction cards, block or cast votes or ballots this
   *  turn" (Expulsion). */
  | { type: "MinionExpelled"; minion: MinionId }
  | { type: "UncontrolledBloodAdded"; seat: SeatId; minion: MinionId; amount: number }
  | { type: "UncontrolledBloodRemoved"; seat: SeatId; minion: MinionId; amount: number }
  | { type: "HandSizeUntilUnlock"; seat: SeatId; delta: number }
  /** A permanent hand size change for the rest of the game. */
  | { type: "HandSizeGained"; seat: SeatId; amount: number }
  /** "Choose a vampire in your uncontrolled region" — the card in play now
   *  names that vampire, and the choice is recorded rather than re-derived
   *  (docs/uncontrolled-graduation-design.md §2). */
  | { type: "UncontrolledChosen"; cardId: CardInstanceId; minion: MinionId }
  /** A card in play records (or, with null, clears) the minion it chose
   *  during a phase (Curmudgeon: "During your prey's unlock phase, you may
   *  choose a minion controlled by your prey"). */
  | { type: "ChosenMinionSet"; cardId: CardInstanceId; minion: MinionId | null }
  /** "Transfer equipment between any two ready Sabbat vampires you control"
   *  (Communal Haven: Cathedral) — the card in play MOVES, keeping its
   *  counters and lock state: it is the same card on a different minion.
   *  docs/blood-and-gear-design.md §3 */
  | { type: "EquipmentMoved"; cardId: CardInstanceId; from: MinionId; to: MinionId }
  /** "…and this vampire may GAIN ONE LEVEL of a Discipline the victim had"
   *  (Cloak of Blood) — a permanent rise on the vampire itself, since the
   *  card that granted it is burned at action resolution. Absent → basic,
   *  basic → superior. docs/torpor-prey-design.md §3 */
  | { type: "DisciplineGained"; minion: MinionId; discipline: string }
  /** A permanent change to a vampire's clan and Sterile trait. */
  | { type: "VampireTransformed"; minion: MinionId; clan: string; sterile: boolean }
  /** `source` absent = a permanent change ("becomes Bahari", Lilith's Blessing);
   *  present = a change that lasts while that card sits on the vampire. */
  | { type: "ClanChanged"; minion: MinionId; clan: string; source?: CardInstanceId }
  // Allies and retainers (phase 3, allies gate).
  /** `disciplines`: "plays cards requiring \<X\> as a vampire" (p. 11) —
   *  optional, so every existing fixture and saved log is untouched.
   *  docs/vozhd-allies-design.md §3 */
  | { type: "AllyEnteredPlay"; seat: SeatId; minion: MinionId; cardId: CardInstanceId; name: string; life: number; strength: number; bleed: number; recruited: boolean; cost?: number; disciplines?: Record<string, DisciplineLevel>; playsAsCapacity?: number; nonUnique?: boolean; owner?: SeatId }
  /** "Put this card in play. It becomes a 1-capacity vampire" (Waters of
   *  Duat, Childe of the Revolution) — a LIBRARY card that becomes a
   *  vampire minion, which is the ally machinery with `kind: "vampire"`.
   *  Printed hunt obligations remain even if the token gains blood.
   *  docs/token-vampire-design.md §§2–3 */
  | {
      type: "VampireTokenEnteredPlay";
      seat: SeatId;
      minion: MinionId;
      cardId: CardInstanceId;
      name: string;
      capacity: number;
      clan: string | null;
      sect: Sect | null;
      /** "…with basic Chimerstry" (Tumnimos). docs/new-vampires-design.md §2 */
      disciplines?: Record<string, "basic" | "superior">;
      /** "…and cannot perform actions this turn" (Creation Rites). §3 */
      cannotActThisTurn?: boolean;
      mustHuntThisTurn?: boolean;
      slaveOf?: string;
      /** When true, this token vampire returns to its owner's CRYPT when
       *  burned (Childe of the Revolution). When absent, it goes to ash heap
       *  like a normal library card (Waters of Duat). */
      crypt?: boolean;
      /** Blood transferred on arrival (Abomination); default 0. */
      blood?: number;
      /** Dual Form enters play locked. */
      locked?: boolean;
      /** Dual Form: the acting vampire this token copies. Both join one
       *  `dualGroup` (the actor's, else the actor's id). */
      dualWith?: MinionId;
      /** Printed base strength; default 1. */
      strength?: number;
      /** Printed bleed; default 1 (Call the Great Beast: 3). */
      bleed?: number;
      /** Most tokens are non-unique; Abomination is unique. */
      nonUnique?: boolean;
      /** Static abilities on the self-attached card text. */
      statics?: PermanentStatics;
      tags?: string[];
      /** "…who is Blood cursed" (Web of Knives Recruit). */
      bloodCursed?: boolean;
    }
  /** A card in play leaves its place WITHOUT going to the ash heap: it is about
   *  to re-enter play elsewhere (Call the Great Beast: "move this card to your
   *  ready region"). docs/created-vampire-design.md §3 */
  | { type: "PermanentDetached"; cardId: CardInstanceId }
  | { type: "MinionBurned"; minion: MinionId }
  | { type: "NextInfluenceTransfersOwed"; seat: SeatId; amount: number }
  | { type: "NextInfluenceTransfersForfeited"; seat: SeatId }
  | { type: "TreatedAsAlly"; minion: MinionId; actionId: ActionId }
  | { type: "AsAllyEnded"; minion: MinionId }
  /** "Remove a vampire from the game" (Golconda: Inner Peace) — p. 16
   *  names this as a distinct fate from burning, and a card keyed on
   *  "burned" must not fire for it.
   *  docs/cross-table-masters-design.md §3 */
  | { type: "MinionRemovedFromGame"; minion: MinionId }
  | { type: "RetainerLifeBurned"; cardId: CardInstanceId; amount: number }
  | { type: "RetainerLifeGained"; cardId: CardInstanceId; amount: number }
  // Politics (docs/politics-design.md).
  | { type: "ReferendumCalled"; actionId: ActionId; seat: SeatId; cardName: string }
  | { type: "TermsChosen"; actionId: ActionId; terms: Record<string, string> }
  | {
      type: "VoteCast";
      actionId: ActionId;
      seat: SeatId;
      source: string;
      count: number;
      inFavor: boolean;
      minion?: MinionId;
    }
  | { type: "EdgeBurned"; seat: SeatId }
  | {
      type: "ReferendumResolved";
      actionId: ActionId;
      passed: boolean;
      votesFor: number;
      votesAgainst: number;
      /** Votes each vampire cast, for `GameState.lastReferendum`. */
      votesByMinion?: Record<MinionId, number>;
    }
  | {
      type: "MovedToUncontrolled";
      seat: SeatId;
      minion: MinionId;
      /** Default: the OWNER's region ("owner's uncontrolled region" cards).
       *  "lastController": Banishment (ANK 20200408-2 / RTR 20000501). */
      home?: "owner" | "lastController";
    }
  /** "Control can change through game effects" (p. 16) — a minion or a
   *  card in play passes to another Methuselah. Ownership is untouched. */
  | {
      type: "ControlChanged";
      target: "minion" | "permanent";
      id: string;
      from: SeatId;
      to: SeatId;
    }
  /** Descent into Darkness: the minion on the card goes out of play, held on
   *  the card, which becomes `seat`'s seat permanent (the minion's permanent
   *  controller) [LSJ 20040526]. */
  | { type: "MinionDescended"; cardId: CardInstanceId; minion: MinionId; seat: SeatId; unlock: boolean }
  /** "This vampire can gain 2 blood" while out of play. */
  | { type: "DescendedBloodGained"; cardId: CardInstanceId; amount: number }
  /** The card is burned and the held vampire returns to the ready region. */
  | { type: "MinionReturnedFromDescent"; cardId: CardInstanceId; seat: SeatId; locked: boolean }
  // Diablerie, rescue, and the blood hunt (docs/diablerie-design.md).
  | { type: "DiablerieCommitted"; diablerist: MinionId; victim: MinionId; victimClan?: string | null }
  | { type: "BloodHuntCalled"; diablerist: MinionId };

// ---------------------------------------------------------------------------
// The impulse cycle — the universal sequencing rule (§2.1, rulebook p. 8)
// ---------------------------------------------------------------------------

export interface ImpulseCycle {
  /** Seats in sequencing order: acting first, defender(s), then clockwise. */
  order: SeatId[];
  /** Whose impulse it is (index into order). */
  cursor: number;
  /** Consecutive passes; reaching order.length means quiescence. */
  passes: number;
}

/**
 * Resolve declared referendum terms to signed per-seat pool deltas, using
 * the map the CARD declared: **positive means that seat GAINS pool.**
 *
 * Lives here rather than in either caller because it has two, and they
 * are asking the same question about different things:
 *
 *  - `viewFor` resolves the terms the caller HAS chosen, so a voter can
 *    price the referendum in front of it;
 *  - the terms decision resolves each CANDIDATE option's params, so the
 *    caller can aim it.
 *
 * One question asked in two places will drift, and the drift here would
 * be a sign error — which is the one mistake this whole mechanism exists
 * to prevent. A generic parse over the keys was built first and cut,
 * because `alloc` names the losers on Kine Resources Contested and the
 * GAINERS on Parity Shift (docs/ai-referendum-view-design.md §5.1).
 */
export function resolvePerSeat(
  terms: Record<string, string>,
  map: { losers?: { key: string; each?: number }; gainers?: { key: string; each?: number } },
): Record<SeatId, number> {
  const out: Record<SeatId, number> = {};
  /** The seats one key names, each with the amount that key carries. */
  const named = (key: string): Array<[SeatId, number]> => {
    const value = terms[key];
    if (!value) return [];
    // "Bob=2,Carol=1" is the only key that carries its own amounts.
    if (value.includes("=")) {
      return value
        .split(",")
        .map((pair) => pair.split("="))
        .filter(([seat, n]) => seat && Number.isFinite(Number(n)))
        .map(([seat, n]) => [seat as SeatId, Number(n)]);
    }
    return value
      .split(",")
      .filter(Boolean)
      .map((seat) => [seat as SeatId, 1]);
  };
  const apply = (side: { key: string; each?: number } | undefined, sign: 1 | -1): void => {
    if (!side) return;
    for (const [seat, amount] of named(side.key)) {
      out[seat] = (out[seat] ?? 0) + sign * amount * (side.each ?? 1);
    }
  };
  apply(map.losers, -1);
  apply(map.gainers, 1);
  return out;
}

/** Who was blocked and who blocked, in a combat born of a block. "Is
 *  considered the acting minion" (Nar-Sheptha) changes the combat ROLES, not
 *  who took the action or who blocked it, so every "the blocker" question
 *  asks here and never `cf.opposing`.
 *  docs/combat-role-overrides-design.md §2 */
export function blockPair(cf: CombatFrame): NonNullable<CombatFrame["roleBase"]> {
  return cf.roleBase ?? {
    acting: cf.acting, actingSeat: cf.actingSeat, opposing: cf.opposing, opposingSeat: cf.opposingSeat,
  };
}

export function newCycle(order: SeatId[]): ImpulseCycle {
  return { order: [...order], cursor: 0, passes: 0 };
}

export function cycleSeat(c: ImpulseCycle): SeatId {
  const seat = c.order[c.cursor];
  if (seat === undefined) throw new Error("impulse cycle has empty order");
  return seat;
}

export function cyclePass(c: ImpulseCycle): void {
  c.passes += 1;
  c.cursor = (c.cursor + 1) % c.order.length;
}

/** "If at any point any Methuselah uses a card or effect, the acting
 *  Methuselah again gets the impulse back" (p. 8). */
export function cycleRewind(c: ImpulseCycle): void {
  c.cursor = 0;
  c.passes = 0;
}

export function cycleQuiescent(c: ImpulseCycle): boolean {
  return c.passes >= c.order.length;
}

// ---------------------------------------------------------------------------
// Frames — the pushdown automaton (§2.2)
// ---------------------------------------------------------------------------

/**
 * "+2 hand size UNTIL THE END OF THE TURN" (Dreams of the Sphinx), "THIS
 * COMBAT, you get +1 hand size" (Rage of Apedemak) — a hand-size bonus
 * with a lifetime, held on the frame whose lifetime it shares and summed
 * by `handSizeOf` on every read.
 *
 * Nothing stores it on the seat and nothing clears it: a combat ends by a
 * strike, by a card, by a combatant leaving play or by the frame being
 * popped, and a flag that must be cleaned up at all of them is one that
 * will survive one of them (the Raptor rule, docs/retainer-wave-design.md
 * §1). The frame going away IS the expiry.
 *
 * `seat` rather than the frame's owner: Dreams prints no timing
 * restriction, so a Methuselah may lock it during somebody else's turn.
 * docs/temporary-hand-size-design.md §2
 */
export interface HandSizeGrant {
  seat: SeatId;
  amount: number;
  /** The granting card, carried only so the discard-down question reads
   *  as English — the question itself is answered by the engine (§4). */
  cardName: string;
  cardId: CardInstanceId;
  /** When the bonus lifts. Absent means with the frame that holds it —
   *  end of turn for a `TurnFrame` grant (Dreams of the Sphinx), end of
   *  combat for a `CombatFrame` one (Rage of Apedemak).
   *
   *  `"discardPhase"` lifts it EARLIER, as that seat's discard phase
   *  opens (Fotini Katsikaris, "until your next discard phase"). The
   *  difference is real and is the point of the card: a bonus that lasted
   *  through the discard phase would let its holder keep the extra card,
   *  where this one makes them shed it before discarding down.
   *  docs/crypt-wave-6.md §5 */
  until?: "discardPhase";
}

/** An automatic unlock effect awaiting the acting Methuselah's ordering
 *  choice. Only serializable identifiers and display text live here; the
 *  card's handler supplies the behaviour when the option resolves. */
export interface PendingUnlockEffect {
  cardId: CardInstanceId;
  cardName: string;
  key: string;
  label: string;
}

/** The menu option that announced an action, kept so "the same action" can
 *  be found in another minion's menu. docs/forced-repeat-design.md */
export interface ActionTemplate {
  kind: string;
  minion: MinionId;
  action?: string;
  name?: string;
  source?: string;
  /** The played card's instance id (a `playCard` option). */
  card?: string;
  targetMinion?: MinionId | undefined;
  equipCards?: CardInstanceId[] | undefined;
  params?: Record<string, string>;
}

/** "…the chosen Osebo MUST attempt the same action" (Massassi's Honor). */
export interface ForcedRepeat {
  /** The card in play that compels it and holds the played cards. */
  cardId: CardInstanceId;
  minion: MinionId;
  seat: SeatId;
  turn: number;
  template: ActionTemplate;
  /** The action card to be played from `cardId`, if the action had one. */
  actionCardId?: CardInstanceId;
  /** The first action's announced target Methuselah. */
  target: SeatId | null;
  /** Set once the repeat is announced. */
  actionId?: ActionId;
}

export interface TurnFrame {
  /** Minions who have played a card requiring Auspex during the current
   *  action — kept here because a rush's combat outlives its action. */
  auspexUsers?: MinionId[];
  /** The last menu option chosen at this frame that may announce an action. */
  announcing?: ActionTemplate;
  /** Actions a card in play compels. docs/forced-repeat-design.md */
  forcedRepeats?: ForcedRepeat[];
  kind: "turn";
  /** A new combat queued by a finished combat, waiting for its aftermath. */
  pendingFollowupCombat?: { acting: MinionId; opposing: MinionId; riders?: RushRiders };
  seat: SeatId;
  phase: TurnPhase;
  turnNumber: number;
  /** "No vampires of that clan may block the acting vampire FOR THE
   *  REMAINDER OF THE TURN" (Clan Loyalty) — the only block bar that
   *  outlives its action, so it lives on the turn rather than on
   *  `ActionFrame.blockRestrictions`. docs/no-combat-design.md §2 */
  clanBlockBars?: Array<{ acting: MinionId; clan: string }>;
  /** Unlock-phase bookkeeping: cards unlocked (automatic, once). */
  unlockDone: boolean;
  /** Edge pool-gain decision handled (only asked of the Edge holder). */
  edgeDone: boolean;
  threatDone?: boolean;
  /** Madness Network: the Methuselahs still to be offered Malkavian actions
   *  after this minion phase's own, in order. */
  networkQueue?: SeatId[];
  networkDone?: boolean;
  /** An action was announced since the other seats were last asked
   *  (docs/between-actions-design.md). */
  betweenDue?: boolean;
  /** The other seats still to be asked between two actions, in order. */
  betweenQueue?: SeatId[];
  /** Enkil Cog: the minions whose locked Cog still lets them take ONE
   *  action in another Methuselah's minion phase. Dropped when that action
   *  resolves; an action canceled as played keeps it (LSJ 20081213-1). */
  cogPermits?: Array<{ seat: SeatId; minion: MinionId; cardId: CardInstanceId }>;
  /** Hanging Fermata: "no cards named Choir are burned". */
  noChoirBurn?: boolean;
  /** Red List minions marked this turn (p. 41). */
  redListMarked?: MinionId[];
  /** Vampires that have used the Red List combat action this turn. */
  redListHunters?: MinionId[];
  skipAsked?: boolean;
  /** "Only one <card> may be played each turn" (Instability), by NAME and
   *  across the whole table — the printed line makes the TURN the scope,
   *  not the seat. Appended as such a card resolves; the frame dies with
   *  the turn, which is the whole of the bookkeeping.
   *  docs/the-edge-design.md §4 */
  oncePerTurnCards?: string[];
  /** Unlock-phase permanent abilities declined/finished (Vessel etc.). */
  unlockAbilitiesDone: boolean;
  /** Actual automatic effects awaiting the acting Methuselah's ordering
   *  choice [LSJ 20110121]. Optional so older saves and fixtures load.
   *  No pass is offered while this is non-empty. docs/pool-drain-design.md §10 */
  pendingUnlockEffects?: PendingUnlockEffect[];
  /** End-of-unlock automatic effects have run (Anarch Revolt). Optional so
   *  older saves and scenario fixtures remain loadable. */
  unlockEndDone?: boolean;
  /** Infernal unlock choices already used this phase, keyed by minion id. */
  infernalUnlockUsed?: MinionId[];
  /** Other seats that passed their "during any Methuselah's unlock phase"
   *  abilities (Homunculus) — asked after the turn's seat, clockwise. */
  unlockOthersDone: SeatId[];
  /** The turn's seat has ended its influence phase and other Methuselahs
   *  are being asked for their "during the influence phase" abilities
   *  (Gather); `influenceOthersDone` lists those who declined. */
  influenceOwnDone?: boolean;
  influenceOthersDone?: SeatId[];
  /** Seats that have taken their one burn-option discard this unlock
   *  phase (p. 17: "limited to one such discard each unlock phase").
   *  Optional so older saves and fixtures load. docs/burn-option-design.md */
  burnOptionUsed?: SeatId[];
  /** Transfers remaining; granted at the start of the influence phase —
   *  1/2/3 on the game's first three turns, then 4 (p. 35). */
  transfersLeft: number;
  /** All transfers of this influence phase are lost (Leandro): later grants
   *  give nothing either. */
  noTransfers?: boolean;
  /** Transfers banked earlier this turn for the influence phase ("If Julia
   *  successfully bleeds, you get +1 transfer this turn"). */
  bonusTransfers?: number;
  /** Master phase actions remaining (default 1, minus out-of-turn debt). */
  masterActionsLeft: number;
  /** This master phase's "two instead of one" action has been given. */
  twoMastersGranted?: boolean;
  /** A master card was played from hand this master phase (Winchester Mansion). */
  playedMasterFromHand?: boolean;
  /** A combat between an acting and a blocking vampire has happened this turn. */
  hadBlockCombat?: boolean;
  /** Master cards just played, awaiting their after-play hooks after any nested choices. */
  pendingMasterPlays?: Array<{ seat: SeatId; cardId: CardInstanceId; name: string; canceled: boolean }>;
  /** Seats whose controlled minions cannot attempt bleed actions this turn. */
  cannotBleedSeats?: SeatId[];
  /** Temporary bleed modifiers attached to minions until this turn ends. */
  /** Minions that performed a card's special hunt action this turn [G00064
   *  RBK: "a minion can only perform this special hunt once per turn"]. */
  specialHuntsThisTurn?: MinionId[];
  bleedBonuses?: Array<{ minion: MinionId; amount: number; untilBlocked?: SeatId }>;
  /** Seats owed a replacement draw once THIS turn is over ("do not replace
   *  until after the current turn", Sonar). Drained at the turn's end beside
   *  the hand-size expiry. docs/conditional-reactions-design.md §3 */
  drawAfterTurn?: SeatId[];
  /** Minions owed an unlock once THIS turn is over ("unlock this vampire at
   *  the end of the turn", Zephyr basic) — so they stay locked for the rest of
   *  the turn and cannot act or block again.
   *  docs/reading-the-outcome-design.md §4 */
  unlockAfterTurn?: MinionId[];
  /**
   * How many NON-MANDATORY minion actions have been announced this turn
   * ("Not usable if any non-mandatory actions have been performed this turn",
   * Uncontrolled Impulse).
   *
   * A hunt by a vampire with no blood is mandatory (p. 21), so it does not
   * count; every other action does. Counted at ANNOUNCEMENT, which is where
   * the blood is still the pre-hunt figure that makes it mandatory.
   * docs/avoiding-the-block-design.md §2
   */
  nonMandatoryActions?: number;
  /** Only one master phase action may be gained from trifles per master
   *  phase (p. 10). */
  trifleGained: boolean;
  /** Card names nobody may play for the rest of this turn ("That card
   *  cannot be played again this turn", Dark Influences). On the turn
   *  frame, so the next turn starts clean.
   *  docs/out-of-turn-cancels-design.md §4 */
  barredNames?: string[];
  /** "While the first chosen vampire is acting this turn, the other chosen
   *  minion cannot block or play reaction cards" (Blind Spot). */
  blindSpots?: Array<{ acting: MinionId; minion: MinionId }>;
  /** "The chosen minion cannot block <clan> until the end of the turn"
   *  (Destructive Secrets). On the turn frame, so the next turn starts clean. */
  minionClanBlockBars?: Array<{ minion: MinionId; clan: string }>;
  /** "Once this turn, when the chosen vampire performs a successful action,
   *  he or she may burn a blood to unlock" (Danse Macabre). */
  successUnlocks?: Array<{ minion: MinionId; cardName: string; cardId: CardInstanceId }>;
  /** Contests settled for this unlock phase (p. 17–18): wins collected,
   *  and every remaining contest paid for or yielded. Optional so old
   *  fixtures and saved logs are untouched. */
  contestsDone?: boolean;
  /** Which contests have already been answered this unlock phase — card
   *  instance ids and minion ids. The cost is paid "during EACH of your
   *  unlock phases", i.e. once per phase per contest, and the questions
   *  are asked one at a time (the `unlockToll` shape), so the loop needs
   *  to know where it got to. */
  contestsHandled?: string[];
  /** "In your discard phase you receive by default one discard phase
   *  action" (p. 37) — spent by a discard, and unused ones are lost.
   *  Effects may grant more (Powerbase: Los Angeles). Optional so old
   *  fixtures keep working: undefined means the default 1. */
  discardActionsLeft?: number;
  /** The last discard action is spent but its REPLACEMENT is still being
   *  asked (a draw redirect — Shilmulo Tarot, Black Market Cache — pushes
   *  a choice frame). The turn ends when this frame surfaces again, not
   *  under the choice: ending it then overwrote the choice frame, lost the
   *  draw, and left this frame on the stack reading as the current turn. */
  endTurnWhenSurfaced?: boolean;
  /** Cards (by id) whose end-of-turn offer was already made this turn
   *  (Carrion Coffin), so `endTurn` re-entered after the answer moves on. */
  endUnlockAsked?: CardInstanceId[];
  /** Actions announced so far in this minion phase, counted so a card can
   *  ask "is this the first action in a minion phase?" (Channel 10).
   *  Incremented at ANNOUNCEMENT, in `applyToFrames` rather than at the
   *  three announce sites, so it cannot drift out of step with them — a
   *  blocked or cancelled action still counts as an action taken.
   *  Optional: undefined reads as 0, so existing fixtures are untouched. */
  minionActionsThisPhase?: number;
  /** "+2 hand size until the end of the turn" (Dreams of the Sphinx).
   *  `endTurn` REPLACES this frame, so the bonus lifts itself — and it
   *  lifts after the discard phase, which is the ordering p. 50 requires.
   *  docs/temporary-hand-size-design.md §3 */
  handSizeBonus?: HandSizeGrant[];
}

/** Steps mirror "Detailed course of an action" (rulebook p. 27) — §3. */
/** Action states A/B/C (p. 27), plus "blocked" and the post-resolution
 *  impulse the after-resolution family plays into
 *  (docs/after-resolution-design.md §2). */
export type ActionStep = "announce" | "A" | "B" | "C" | "blocked" | "afterResolution";

/** The action card an action was announced with — set aside, out of play,
 *  until resolution (p. 25); burned at resolution or on block (p. 27). */
export interface ActionCardRef {
  instance: CardInstance;
  mode: DisciplineLevel | null;
  /** Choices fixed at announcement (e.g. the uncontrolled target). */
  params: Record<string, string>;
}

/** A minion burned, and the minion credited with burning it (a combat
 *  opponent, or the acting minion of a directed action). */
export interface BurnRecord {
  burner: MinionId;
  victim: MinionId;
  victimController: SeatId;
  /** Vampire or ally — "burns another VAMPIRE" (Draught of the Soul). */
  victimKind?: "vampire" | "ally";
}

export interface ActionFrame {
  /** Minions burned while this action resolved, with the burner credited. */
  burns?: BurnRecord[];
  /** "…to make the action unblockable" (Trophy: No Questions). */
  noBlocks?: boolean;
  /** Minions that attempted to block this action, whether or not the
   *  block went through (Blessing of Chaos, LSJ 20080818). */
  blockAttemptedBy?: MinionId[];
  /** Minions barred from blocking this one action (Creeping Infection). */
  barredBlockers?: MinionId[];
  /** Predator's Mastery: weak minions cannot block. */
  barWeakBlockers?: number;
  /** "…this vampire can choose to cancel the resulting combat if this
   *  action is blocked" (Stone Travel): asked when the block combat starts. */
  mayCancelBlockCombat?: { seat: SeatId; cardName: string; cardId: CardInstanceId };
  kind: "action";
  /** Life owed if this action is blocked and combat occurs. */
  blockedLifeCost?: { minion: MinionId; amount: number }[];
  /** Disciplines required by action modifiers played this action. */
  modifierDisciplines?: string[];
  /** "No other equipment can increase the bleed amount of this action." */
  noEquipmentBleed?: boolean;
  /** A combat queued at the end of another combat during this action. */
  pendingFollowupCombat?: { acting: MinionId; opposing: MinionId; riders?: RushRiders };
  /** "…THIS ACTION" effects earned in a combat (Target Hand's -1 strength,
   *  Target Leg's maneuver/press restriction), keyed by the affected
   *  minion. Kept here so a later combat of the same action gets them. */
  combatEffects?: Record<MinionId, { strengthPenalty?: number; moveDisciplines?: string[] }>;
  /** "…if that Nosferatu blocks, you get +1 hand size during the resulting
   *  combat" (Destilaria Estrela da Paraíba): granted when the block turns
   *  into combat, lapsing with the combat frame. */
  combatHandBonus?: Array<{ seat: SeatId; amount: number; cardName: string; cardId: CardInstanceId; onlyIfBlocked?: boolean }>;
  /** A weapon arrived on the acting minion during this equip action's
   *  success (Gift of Bellona [val]). */
  equippedWeapon?: boolean;
  /** Gift of Bellona [VAL]: the blocked equip card is on the minion, so it
   *  is not filed in the ash heap and not equipped a second time. */
  cardEquippedOnBlock?: boolean;
  /** "If that action is blocked, instead of resolving the block, <this
   *  minion> enters combat with and locks the blocking minion" (Iara): the
   *  block still succeeds and locks the blocker, but the combat is between
   *  the redirecting minion and the blocker, and the actor stays out. */
  blockRedirectTo?: MinionId;

  /** A pre-referendum ambush makes the referendum conditional on the
   *  acting vampire remaining in the ready region throughout the combat.
   *  Keep the interruption even if the vampire subsequently returns. */
  preReferendumCombat?: { actingLeftReady: boolean };
  actionId: ActionId;
  /** Transient vampires represented by cards in play during their block
   *  attempts (Unleash Hell's Fury). Kept off every seat's minion array so
   *  they cannot act or be targeted as ordinary minions. */
  pseudoMinions?: Record<MinionId, MinionState>;
  /** Snapshot of the acting minion's kind/path at announcement, so
   *  after-resolution triggers (Forward Momentum) still read them if the
   *  actor was burned during a blocked combat. */
  actingIsVampire?: boolean;
  actingPath?: string | null;
  actionKind: ActionKind;
  /** Non-null when the action was announced with an action card. */
  card: ActionCardRef | null;
  /**
   * This action is a POLITICAL ACTION, so success calls a referendum
   * (p. 24, p. 27): announced with a political action card, or granted as
   * one by a card in play. A political action is a type of action whatever
   * provided it (p. 24), and before 0.11.54 only the first set this, so
   * Aaradhya, Oluwafunmilayo and the bots all saw a granted referendum as
   * a plain action. docs/granted-action-requirements-design.md §4
   *
   * On the frame rather than looked up from the card's handler on each
   * read, because `viewFor` is the consumer and it is given a state
   * rather than a registry — and a projection that had to consult the
   * handler registry would be a second place that knows what a political
   * action is. docs/ai-block-action-value-design.md §3
   */
  political?: boolean;
  /** A granted action that is an "equip action" (Vast Wealth's provided
   *  action — [TOM 19960130] [RTR 19960124]) — the granted-action
   *  counterpart of `handler.isEquipment`/`isEquipAction`, since a granted
   *  action has no `card`. */
  equipAction?: boolean;
  acting: MinionId;
  actingSeat: SeatId;
  /** Primary target Methuselah for directed actions (bleed); null for
   *  undirected actions (hunt). Updated by TargetChanged, which reopens
   *  blocks (§3.4). `targetSeats` retains the complete set for actions that
   *  target several Methuselahs. */
  target: SeatId | null;
  /** Every Methuselah targeted at announcement, including the acting seat
   *  when the card chooses them. Optional for singleton/old saved actions.
   *  docs/directed-target-sets-design.md §2 */
  targetSeats?: SeatId[];
  directed: boolean;
  /** Non-null for actions directed at a minion (rush; later diablerie,
   *  rescue — docs/rush-actions-design.md). Directedness derives from
   *  the target's controller: another Methuselah's minion → directed at
   *  that seat; your own → undirected (p. 25, p. 52). */
  targetMinion: MinionId | null;
  /** "During that combat" rider credits fixed at announcement (Umbrous
   *  Clutch superior's maneuver) — folded into the combat frame if the
   *  rush succeeds. */
  rushRiders: RushRiders | null;
  /** "At the end of that combat, if <who is still standing>, <payoff>"
   *  (Abuse of Power, Pillars Fall, Hunting the Beast) — carried from
   *  announcement to `finishAction`, which installs it on the rush's OWN
   *  combat. A blocked rush fights the blocker and gets neither this nor
   *  `rushRiders`: "that combat" is the one the card announced.
   *  docs/rush-outcome-design.md §2 */
  combatOutcome: AfterCombatRider | null;
  /** "Ⓓ Stun an unlocked vampire" (Mind Numb) — an action card from hand
   *  that NAMES a minion but does not fight it. A successful cardEffect
   *  action with a `targetMinion` otherwise enters combat with it, and
   *  the opt-out existed only for granted actions (Cave of Apples), never
   *  for a card played from hand. docs/stun-design.md §6 */
  noCombatOnSuccess?: boolean;
  /** "The target vampire is considered the acting minion during that
   *  combat" (Deep Song superior) — the rush combat is pushed with the
   *  sides swapped. docs/last-buildable-design.md §3 */
  invertCombatRoles?: boolean;
  /** "…AND LOCK a vampire" (Deep Song superior) — applied with the combat
   *  push, on success. */
  lockTargetOnSuccess?: boolean;
  /** "Ⓓ Enter combat with a LOCKED minion" (Ambush, Fleetness superior)
   *  — re-read at RESOLUTION, not just at announcement. *"If the action
   *  is unblocked when it resolves and the target is unlocked, the action
   *  fizzles (cost is paid, it is considered successful, but no combat
   *  occurs)"* [Ambush ruling]. The target can unlock between the two
   *  moments, and without this the rush would fight a minion the card
   *  could never have named. */
  rushRequiresLockedTarget?: boolean;
  /** Harass: the target must be locked OR a vampire with at most this much
   *  blood, re-read at resolution [LSJ 20070411] [LSJ 20090514]. */
  rushMaxBloodUnlessLocked?: number;
  /** How the action turned out, recorded as it resolves so a card played
   *  in the after-resolution window can gate on "only usable if the
   *  action was successful" / "…was blocked" after the fact. */
  resolvedSuccess?: boolean;
  /** A target's pool surcharge is paid once per action. */
  directedTaxPaid?: boolean;
  /** "You cannot gain the Edge this action. If you would get the Edge, it
   *  is BURNED INSTEAD" (Leverage). Not a suppression: p. 21's successful
   *  bleed still moves the token, it just moves it to the middle of the
   *  table rather than to the bleeder. Scoped to the action because that
   *  is what the card says, and the bleed that would hand the Edge back
   *  is this same action's.
   *  docs/the-edge-design.md §3 */
  edgeBurnedInsteadOfTaken?: boolean;
  /** "The next card that would change the target of this bleed is
   *  canceled as it is played" (Two Wrongs) — spent by the first play
   *  whose frame says `redirectsBleed`. Lives and dies with the action.
   *  docs/bleed-redirects-design.md §2 */
  redirectShield?: boolean;
  /** "If more than 1 pool is bled in this action, ignore the excess"
   *  (Contingency Planning) — a ceiling on the pool BURNED, not on the
   *  bleed amount, so a card reading the amount still sees it.
   *  docs/bleed-redirects-design.md §3 */
  bleedPoolCap?: number;
  /** "You burn pool for this bleed instead of the target Methuselah (and the
   *  bleed is still successful)" (Major Boon) — the seat that pays. The
   *  target, the Edge and every success hook are unchanged.
   *  docs/boons-design.md §3 */
  bleedPayer?: SeatId;
  /** The Major Boon PLAYED on this bleed: "…or this card if you don't burn
   *  at least 1 pool" — burned by `finishAction` unless `bleedBoonPaid`. */
  bleedBoonCard?: CardInstanceId;
  bleedBoonPaid?: boolean;
  /** The Rising barred the actor's pool gain when the bleed landed, before
   *  the Edge moved; a VP gained since lifts it. */
  poolBarredAtBleed?: boolean;
  /** A Major Boon has been played or burned on this bleed. From then on only
   *  cards usable "when the action would be successful" may be played
   *  [LSJ 20090205], and no second boon [LSJ 19990218]. */
  bleedBoonApplied?: boolean;
  /** After a would-be-successful bleed replacement, restrict later cards. */
  bleedWouldSucceedOnly?: boolean;
  /** "This vampire burns 1 blood to continue the action AS IF UNBLOCKED"
   *  (Go-getter superior) — set in the `action.afterResolution` window and
   *  consumed the moment that window closes, which is the only point at
   *  which the action's success effects can still be run without
   *  repeating its tail (docs/ledger-closeout.md §11). */
  continueUnblocked?: boolean;
  /** Ambulance: continuation reopens block declarations, preserving prior
   *  declines. A later successful block burns the equipment. */
  reopenBlocks?: boolean;
  /** A continued action's card was taken back out of the ash heap; it is
   *  filed there again when the action finishes [LSJ 20070808-1]. */
  cardBackInLimbo?: boolean;
  /** The action card was played off a store that removes it from the game
   *  when burned (The Erciyes Fragments: "When that card is burned, remove
   *  it from the game instead") — stamped from the play frame's
   *  `removeAfterPlay`, because an action card is burned at ACTION
   *  resolution, where `afterPlayedCardFiled` never sees it. */
  removeCardFromGame?: boolean;
  /** How this action was announced from the minion menu, and at whom. */
  announced?: ActionTemplate;
  announcedTarget?: SeatId | null;
  /** Massassi's Honor played on this action, waiting for it to finish. */
  honor?: { cardId: CardInstanceId; minion: MinionId };
  /** Cheat the Fates [tem]: the acting vampire cannot play other cards
   *  requiring any Discipline during this action. */
  barDisciplines?: boolean;
  /** Minions who attempt to block this action and fail become locked
   *  before action resolution" (Faceless Night). Set when the card
   *  resolves; every `BlockFailed` from THAT MOMENT appends to
   *  `failedBlockersToLock`, because p. 48 says the card does not lock
   *  retroactively. docs/end-action-design.md §5 */
  lockFailedBlockers?: boolean;
  failedBlockersToLock?: MinionId[];
  /** A successful political action calls a referendum whose effects belong
   *  to this card (p. 27). Set from BOTH paths: a political action card
   *  played from hand, and a political action GRANTED by a card in play
   *  ("vampires can call a referendum to burn this card"), which has no
   *  `card` at all. docs/pool-drain-design.md §6 */
  referendumSource?: {
    cardName: string;
    cardInstanceId: CardInstanceId;
    /** True when a card ALREADY IN PLAY granted the political action, as
     *  opposed to a political action card played from hand. War of Ages is
     *  both — played from hand it puts itself in play, and once in play it
     *  can be voted out — so its handler needs to tell its own two
     *  referendums apart. */
    fromCardInPlay?: boolean;
    /** Handler wrapper used when one political action delegates its terms and
     *  outcome to another (Charming Lobby). Card identity stays cardName. */
    handlerName?: string;
    handlerMode?: DisciplineLevel | null;
    params?: Record<string, string>;
  };
  /** Non-null for an action that targets a card in play ("Minions can burn
   *  this card as a Ⓓ action") — the action is directed at that card's
   *  controller, who is therefore the only seat that may block (p. 25 via
   *  p. 19's Ⓓ reminder; docs/granted-actions-design.md §3). */
  targetPermanent: CardInstanceId | null;
  /** Every card in play targeted at announcement, for a multi-card action
   *  such as Poison the Well of Life superior. `targetPermanent` remains the
   *  primary target for singleton readers. */
  targetPermanents?: CardInstanceId[];
  /** A card in play spent when this action succeeds. */
  burnOnSuccess?: CardInstanceId;
  /** A card in play spent if this action is blocked, with no combat. */
  burnIfBlockedNoCombat?: CardInstanceId;
  /** Non-null for an action granted by a card in play whose effect is
   *  something other than entering combat ("Hecata you control can add 1
   *  counter to this card as a +1 stealth action" — Pit of Contemplation).
   *  On success the granting card's `resolveGrantedAction` runs
   *  (docs/granted-actions-design.md §4.2). */
  grantedEffect: {
    cardId: CardInstanceId;
    cardName: string;
    key: string;
    params: Record<string, string>;
  } | null;
  /** A GRANTED action "is considered to be an action requiring the listed
   *  clan" [LSJ 20080604] — the clans in the grant's own sentence ("Hecata
   *  you control can add 1 counter"), never the granting card's icon: The
   *  Gate of Acheron's burn action requires nothing. On the frame rather
   *  than `grantedEffect` because a rush grant has no effect, and per
   *  action rather than per card because one card grants both kinds. Read
   *  only through `actionRequiresClans`. Clans only, by owner decision:
   *  nothing in the pool reads a granted sect, capacity or title.
   *  docs/granted-action-requirements-design.md §3 */
  grantRequires?: { clans: string[] };
  /** The card in play that granted this action, if one did. */
  grantSource?: CardInstanceId;
  /** The equipment card that PROVIDED this action while attached to the actor;
   *  if it is no longer attached at resolution the action fizzles [RTR 19960221]. */
  equipmentSource?: CardInstanceId;
  /** "…as a Ⓓ action that costs 2 pool" — a granted action's own cost,
   *  paid at resolution and only on success (p. 27). */
  grantedCost: { pool?: number; blood?: number; burnEdge?: boolean } | null;
  /** The action resolved unblocked but its Edge-dependent effect could not be paid. */
  grantedEdgeCostUnpaid?: boolean;
  /** "…can use those counters to pay some or all of the cost" — the split
   *  chosen at announcement, spent at resolution like the rest of the cost
   *  (docs/cost-sources-design.md §2). Empty for a play paid in full by
   *  its own Methuselah. */
  costFromCards?: Array<{ cardId: CardInstanceId; blood: number; pool: number }>;
  /** Rescue-from-torpor's 2-blood cost split, fixed at announcement
   *  (p. 23 — the cost is a detail defined at announcement, p. 25);
   *  `fromActor` + `fromVictim` = 2. Null for non-rescue actions. */
  rescueSplit: { fromActor: number; fromVictim: number } | null;
  /** The basic "equip from another minion you control" action: the
   *  equipment cards announced with it (rulebook, Equip). They move to
   *  the acting minion on success; docs/equip-from-minion-design.md. */
  equipMove?: CardInstanceId[];
  /** The copy of the card in play this action is performed through — the
   *  identity "cannot perform the same action again" reads
   *  (docs/end-action-design.md §4a). */
  grantKey?: string;
  step: ActionStep;
  /** The action was CANCELLED (Tangle Atropos' Hand, The Kiss of Ra) rather
   *  than merely ending unsuccessfully — "after an action resolved" triggers
   *  such as Dabbler do not fire [ANK 20220411]. */
  canceled?: boolean;
  /** The card-granted action this is ("once each turn per minion"), so a
   *  CANCELED one can be taken again. */
  grantedUse?: { source: CardInstanceId; minion: MinionId; key: string };
  /** Monster triggers recorded when a combat involving the bearer ended,
   *  offered alongside after-resolution plays so the controller can order
   *  them in the same after-combat window [ANK 20230314]. */
  afterCombatMonster?: Array<{
    cardId: CardInstanceId;
    minion: MinionId;
    opposing: MinionId;
  }>;
  /** Every combat of this action that has ended, oldest first — who fought
   *  whom. Read by "usable after a combat involving this vampire"
   *  (Cardinal Sin: Insubordination). */
  combatsEnded?: Array<{ acting: MinionId; opposing: MinionId }>;
  /** Sticky per-seat "declined to block" flags (p. 27 A.3), cleared only by
   *  a target change. Distinct from the freely-rewinding impulse cursor. */
  declinedBlocks: SeatId[];
  /** Same modifier/reaction card once per action per minion (p. 10). */
  /** `mode` lets a per-action limit be scoped to ONE mode ("only one
   *  Form of Mist at superior each action") the way
   *  `oncePerCombatAtSuperior` does for a combat. `actor` and `params`
   *  let an action-takeover query replay earlier requirements; both are
   *  optional so old saves and hand-built fixtures remain valid. */
  played: Array<{
    minion: MinionId;
    card: string;
    mode?: DisciplineLevel | null;
    cardId?: CardInstanceId;
    actor?: MinionId;
    params?: Record<string, string>;
  }>;
  /** A regular modifier or reaction was played; announcement-only effects
   * cannot be played later, even if that card was cancelled. */
  announcementWindowClosed?: boolean;
  /** Who successfully blocked (for "if they do not block" riders). */
  blockedBy: MinionId | null;
  /** Deferred "burn N if this minion did not block" (Forced Awakening).
   *  `seat` set: the penalty is N POOL from that Methuselah instead of N
   *  blood from the minion (WMRH Talk Radio), the minion still naming
   *  whose failure to block triggers it. `blockedAfterRegistration` remembers
   *  a block made AFTER this effect was used; unlike `blockedBy`, it survives
   *  Form of Mist continuing the action as unblocked [LSJ 20070417], and a
   *  block made before registration never sets it [ANK 20230319]. Optional
   *  only so pre-latch saved games remain readable.
   *  docs/unlock-and-block-design.md §Verification 2026-12-16 */
  notBlockPenalties: Array<{
    minion: MinionId;
    amount: number;
    seat?: SeatId;
    blockedAfterRegistration?: boolean;
  }>;
  /** "After action resolution, if that action was successful, unlock the
   *  acting minion" (Warsaw Station) — conditional on SUCCESS, unlike
   *  `notBlockPenalties`, which runs either way. */
  unlockOnSuccess: MinionId[];
  /** The same, but waiting for the referendum too and re-checking the clan
   *  (Warsaw Station). */
  unlockAfterConclusion?: Array<{ minion: MinionId; clan: string }>;
  /** The acting minion went to torpor during this action. */
  actorFell?: boolean;
  /** …and was brought back out of it: the action cannot be continued. */
  endedByFall?: boolean;
  /** Big Game: "unlocks at the end of the action if he or she is still
   *  ready" — on ANY end of the action (successful or blocked), but only if
   *  the acting minion is still ready. Unlike `unlockOnSuccess`. */
  unlockActorIfReady?: boolean;
  /** Coagulated Entity: the same-circle Blood Brothers chosen at
   *  announcement. "Before the combat begins, each chosen vampire must move
   *  1 blood to the acting vampire or this action is canceled." */
  circleTribute?: MinionId[];
  /** Familial Bond: the Laibon whose block carries the card. If that block
   *  fails the acting minion's controller may make the action fail; if the
   *  action succeeds the Laibon may lock to fight the actor. */
  familialBond?: { laibon: MinionId; cardName: string; cardId: CardInstanceId; failAsked?: boolean };
  /** "\<This vampire\> can burn N blood to unlock \<self | the acting
   *  ally\> after action resolution" (Paths in Two Worlds superior, Gifts
   *  From Hereafter superior) — unlike `unlockOnSuccess`, it is an OFFER
   *  with a cost, so it is raised as an optional ChoiceFrame during
   *  resolution rather than applied. Optional so existing fixtures and
   *  saved logs are untouched. docs/wraith-zombie-design.md §4 */
  afterResolutionUnlocks?: Array<{
    payer: MinionId;
    target: MinionId;
    blood: number;
    ifSuccessful?: boolean;
    cardName: string;
    cardId: CardInstanceId;
  }>;
  /** The Art of Memory: "move one card played by this vampire during this
   *  action from your ash heap to your hand" — offered after resolution.
   *  docs/art-of-memory-design.md */
  afterResolutionRetrieves?: Array<{
    minion: MinionId;
    seat: SeatId;
    ifSuccessful?: boolean;
    cardName: string;
    cardId: CardInstanceId;
  }>;
  /** "Lock when an anarch announces a hunting action. If that action is
   *  successful, the anarch gains an additional blood" (Hospital Food) — the
   *  payout is bought at ANNOUNCEMENT and collected at resolution, so it
   *  rides on the action frame: a blocked hunt spends the lock and pays
   *  nothing, which is the price the card prints.
   *  docs/hunt-payouts-design.md §2 */
  huntBonusBlood?: Array<{ minion: MinionId; amount: number }>;
  /** "The hunting vampire gets +2 HUNT this action" (Tainted Vitae) — a
   *  hunt VALUE, so it rides into `payHunt` with the minion's own "+N hunt"
   *  and, on a steal hunt, is taken from the target [RTR 20030519].
   *  docs/hunt-success-design.md §3 */
  huntBonus?: number;
  /** "This vampire does not gain any blood from the hunt" (Masquerade
   *  Endangered) — and a hunt that gains no blood is not successful
   *  [LSJ 20050720-2], so nothing keyed to success fires either. §2 */
  huntGainsNoBlood?: boolean;
  /** "Instead, the acting vampire and this reacting minion each gain N
   *  blood" (Final Loosening [aus]): every blood the acting minion would
   *  gain from this action is replaced by one gain of `each` for the actor
   *  and one for the reactor. `paid` — the replacement was made; `busy` —
   *  guards the replacement's own events. */
  bloodGainSwap?: { reactor: MinionId; each: number; paid: boolean; busy: boolean };
  /** Written by `payHunt`: the hunt GAINED blood, which is what "successfully
   *  hunts" means [LSJ 20050720-2] — a different question from
   *  `resolvedSuccess`, which a hunt that steals nothing still answers yes
   *  to. Read by "only usable when a vampire successfully hunts" (XTC-Laced
   *  Blood) after resolution. §1 */
  huntSucceeded?: boolean;
  /** A blood hunt interrupted action resolution; resume the tail with this
   *  permanent-entry result once the referendum has finished. */
  awaitingBloodHunt?: boolean;
  bloodHuntResolutionEntered?: boolean;
  /** A political action's referendum is part of its resolution (docs/referendum-in-action-design.md):
   *  `preReferendum` — the window open is `action.beforeReferendum` (Yawp Court); `referendumCalled` — the
   *  referendum has been called (or found not to be) while this frame stayed on the stack; `awaitingReferendum`
   *  — it is above this frame now, and `action.afterResolution` opens once it has gone; `cardInLimbo` — the
   *  political action card played from hand is in limbo until the tally burns it [LSJ 20070927]. */
  preReferendum?: boolean;
  referendumCalled?: boolean;
  awaitingReferendum?: boolean;
  cardInLimbo?: boolean;
  /** A success effect is awaiting card-owned choices; the action tail must
   * wait until those choices (including redirected draws) have finished. */
  pendingSuccessChoices?: { entered?: boolean; continued?: boolean; rerun?: boolean };
  /** The acting minion's blood when this card action was announced — the
   *  "could he pay the full price then?" half of Nergal's elective use
   *  [LSJ 20091021-2 b]. docs/nergal-design.md */
  bloodAtAnnounce?: number;
  /** The player declined a once-each-turn cost reduction at resolution
   *  (Nergal): the action is priced without it and the use stays unspent. */
  declineOnceCostMods?: boolean;
  /** The use/don't question was already put for this resolution. */
  onceCostAsked?: boolean;
  /** Success effects are complete, but queued combats must finish before
   * action resolution and its after-resolution window can complete.
   * `continued` resumes Go-getter's success tail rather than the ordinary
   * resolution tail. */
  pendingSuccessCombats?: { entered: boolean; continued?: boolean };
  /** The ordinary successful rush has been queued (or fizzled) already, so
   * `finishAction` cannot push a second copy after the after-resolution window. */
  successRushHandled?: boolean;
  /** Seats whose card replacement waits "until after this action". */
  drawAfter: SeatId[];
  /** Of those, the replacements that may instead take the played card back
   *  from the ash heap (Steely Tenacity). */
  selfRedraws?: { seat: SeatId; cardId: CardInstanceId; name: string }[];
  /** "Reaction cards cost +1 blood or life" (Consign to Oblivion), "the
   *  next reaction card costs +1" (Unleashing the Bestial Soul superior)
   *  — play-cost modifiers scoped to this action.
   *  docs/play-cost-design.md §2 */
  playCostMods: PlayCostMod[];
  /** "Those cards are not replaced until the end of the action" (Consign
   *  to Oblivion superior) — the dynamic form of the handler's static
   *  `delayedReplace: "afterAction"`, matched against the same card
   *  types a `PlayCostMod` names. */
  delayReplaceTypes: PlayCostCardType[];
  /** Blood Weakens: seats whose replacement for a Discipline card is held to the end of this action. */
  drawAfterWeakened?: SeatId[];
  /** "The chosen minion cannot play reaction cards this action"
   *  (Unleashing the Bestial Soul). Read where `canReact` gates reaction
   *  enumeration; it does NOT stop them blocking — the card says
   *  reaction CARDS. */
  noReactionsFrom: MinionId[];
  /** "Equipment and conviction cards cannot grant intercept this action
   *  (any intercept they grant is lost)" (Din of the Damned). Read where
   *  intercept is summed: equipment statics on a blocker, or on the acting
   *  minion, add nothing. docs/din-of-the-damned-design.md */
  noEquipmentIntercept?: boolean;
  /** If this action is blocked, each round of that combat is close (Storm Sewers). */
  closeCombatIfBlocked?: boolean;
  /** "If this vampire blocks, it gets N optional maneuvers/presses (and/or
   *  neither combatant strikes the first round) in the resulting combat"
   *  (Spirit's Touch, Rat's Warning, One With the Land) — keyed by the
   *  reacting minion, applied when its block starts combat. */
  blockerCombatRiders: Record<
    MinionId,
    {
      maneuver: number;
      press: number;
      maneuverOrPress?: number;
      strength?: number;
      noStrikeFirstRound?: boolean;
      /** "Strike cards cost the acting minion +1 blood or life during
       *  the resulting combat" (Ensnare a Beast superior) — conditional
       *  on the block actually happening, so it rides here rather than
       *  applying when the card is played. */
      playCostMod?: PlayCostMod;
      /** "…can prevent 1 damage during the FIRST ROUND of the resulting
       *  combat" (Precognition). Its own credit pool, because
       *  `preventCredits` is combat-long.
       *  docs/blocker-riders-design.md §3 */
      prevent?: number;
      /** "…and cannot use equipment during the resulting combat"
       *  (Form of the Bat). */
      noEquipment?: boolean;
      /** "…they can burn N blood to unlock after block resolution"
       *  (Truth in Darkness) — an OPTION offered once combat begins. */
      unlockForBlood?: number;
      /** "…they can strike: combat ends during the first round"
       *  (Night Terrors). */
      stealBloodStrike?: number;
      combatEndsStrike?: boolean;
      /** Internal Recursion [pre]: own combat-ends strike against an ally or
       *  younger acting vampire unlocks this blocker before combat ends. */
      unlockOnCombatEndsIfOpposingAllyOrYounger?: boolean;
      /** Internal Recursion [tem]: set the first round's range at combat start. */
      setRange?: "close" | "long";
      /** Internal Recursion [TEM]: the acting minion skips its next unlock. */
      opponentSkipNextUnlock?: boolean;
      foeBarredDisciplines?: string[];
    }
  >;
  /** The mirror of `blockerCombatRiders`, for the ACTING minion: "if this
   *  vampire is blocked, they can prevent 1 damage during the resulting
   *  combat" (Beast Meld), "this Anarch gets +1 strength this action"
   *  (Invigorate) — applied when a block turns into combat
   *  (docs/actor-riders-design.md). Cumulative across cards. */
  actorCombatRider: {
    maneuverOrPress?: number;
    firstRoundManeuver?: number;
    foeNoManeuver?: boolean;
    firstRoundLong?: boolean;
    combatEndsFirstRound?: boolean;
    foeNoCombatEnds?: boolean;
    /** Dive Bomb: the blocking minion's optional presses in the first round. */
    foeFirstRoundPress?: number;
    prevent: number;
    strength: number;
    /** Optional strength offered before range in round one (Show of Force). */
    optionalStrength: number;
    maneuver: number;
    press: number;
    handStrikesAggravated: boolean;
    /** "All damage inflicted on vampires during the resulting combat is
     *  aggravated" (Dawn Operation). Symmetric — it applies to BOTH
     *  combatants, unlike everything else on this record — but it is
     *  carried into combat the same way, so it rides here.
     *  docs/dawn-operation-design.md */
    combatAggravated: boolean;
    longManeuver?: number;
    /** "…and cannot use equipment during the resulting combat" (Form of
     *  the Bat's modifier mode) — the mirror of the blocker's own.
     *  docs/blocker-riders-design.md §2 */
    noEquipment?: boolean;
  };
  /** Strength granted to any minion during the combat resulting from this
   *  action (Alvusia). */
  combatStrengthRiders?: Array<{ minion: MinionId; amount: number }>;
  /** "This vampire unlocks and attempts to block" (Sense the Savage Way) —
   *  a reaction records the forced block here; the settle loop converts it
   *  into a normal block attempt when control returns to the action. */
  pendingAutoBlock?: { minion: MinionId; interceptBonus: number; partner?: MinionId };
  /** Coterie Tactics: the open block attempt by `blocker` counts `partner`'s
   *  intercept too (summed) and, on success, locks both and lets the
   *  controller pick which one blocks. docs/coterie-tactics-design.md */
  jointBlock?: { blocker: MinionId; partner: MinionId };
  /** "If this vampire does not block this action, lock / attach after
   *  action resolution" (Dogged Pursuit) — settled at action resolution
   *  for any minion that is not the successful blocker. */
  /** Cards limited to one use of a level per action that have had it. */
  onceThisAction?: string[];
  /** Minions that will not lock if they are the successful blocker. */
  noLockBlockers?: MinionId[];
  blockPenalties: Array<
    | { minion: MinionId; kind: "lock" }
    | { minion: MinionId; kind: "attach"; cardId: CardInstanceId; cardName: string }
  >;
  /** Minions that may burn for +1 intercept during this action — a built-in
   *  offered in their block attempts; action-scoped, so it clears when the
   *  action frame pops. "During this action, this vampire can burn 1 blood
   *  to get +1 intercept" (Eyes of the Wild) is repeatable and paid in the
   *  blocker's blood; "once this action you may burn 1 pool to give that
   *  vampire +1 intercept" (Special Report) is spent after one use and paid
   *  from the granting Methuselah's pool. docs/master-intercept-design.md §2 */
  interceptBurnGrants: InterceptBurnGrant[];
  /** "If this vampire blocks, put this card on the acting minion; you still
   *  control it" (Melange) — attached (as a seat-level permanent of the
   *  blocker, tagged with the actor) when this blocker's block succeeds. */
  attachOnBlock: Array<{ blocker: MinionId; cardId: CardInstanceId; cardName: string; seat: SeatId;
    /** Put on the acting minion itself with these statics (Darksight). */
    onActor?: PermanentStatics }>;
  /** Card-in-play instance ids whose "once each action" ability was used
   *  this action (Under Siege) — action-scoped, clears when the frame pops. */
  usedInPlayAbilities: CardInstanceId[];
  /** "If the bleed is successful, this vampire can burn 2 of your corruption
   *  counters from a minion of the target to unlock" (Revelation of the
   *  Serpent) — settled at action resolution. */
  corruptionUnlocks: Array<{ minion: MinionId; seat: SeatId; cardId?: CardInstanceId }>;
  /** "Minions [without Oblivion] must burn 1 blood [or life] to attempt to
   *  block this action" (docs/block-tax-design.md) — a toll paid when a
   *  block is declared. Several are cumulative; each entry names who is
   *  exempt and what may pay it. */
  blockCosts: Array<{
    amount: number;
    /** "1 blood" excludes allies, who have no blood; "1 blood or life"
     *  lets them pay out of their life counters. */
    payWith: "blood" | "bloodOrLife";
    /** "Minions without Oblivion" — a minion with this discipline owes
     *  nothing towards this entry. */
    exemptDiscipline?: string;
    /** "VAMPIRES must burn 1 blood to attempt to block" (Stiff Contempt)
     *  — a kind filter. Absent = every minion. Read BEFORE the
     *  "allies cannot pay blood" rule, so a vampires-only toll leaves
     *  allies able to block rather than barring them outright. */
    kinds?: MinionKind[];
    source: string;
  }>;
  /** "During this action, minions cannot unlock" (The Sleeping Mind
   *  superior) — shuts off the unlock-and-block cluster for this action. */
  noUnlock: boolean;
  /** "This vampire takes N unpreventable environmental aggravated damage
   *  after action resolution" (Daring the Dawn) — settled once the action
   *  has resolved, outside any combat. */
  afterResolutionDamage: Array<{
    minion: MinionId;
    amount: number;
    aggravated: boolean;
    /** "This vampire can burn N blood to be IMMUNE to this aggravated
     *  damage" (Rutor's Hand superior) — a pay-to-opt-out on damage the
     *  card itself deals. The question has to be asked BEFORE the damage
     *  lands, so the item carries the offer and the damage loop raises a
     *  ChoiceFrame instead of inflicting (docs/ledger-closeout.md §10).
     *  `cardName`/`cardId` route that frame back to the card's handler. */
    optOut?: { blood: number; cardName: string; cardId: string };
  }>;
  /** "…you can put this card on this vampire after action resolution, if
   *  the bleed is successful" (Fever Pitch superior). The card was played
   *  as the bleed modifier and is HELD here until the action resolves; it
   *  is put on the vampire then, or filed in the ash heap otherwise. */
  /** High Aye: asked after resolution if the action succeeded. */
  discardOnSuccess?: Array<{ seat: SeatId; count: number; cardName: string; cardId: CardInstanceId }>;
  /** "Hand size is one larger for the remainder of this action" (High Orun);
   *  discarded down when the action frame pops. */
  handSizeBonus?: HandSizeGrant[];
  /** Ghouled cards waiting for the recruit action to succeed. */
  ghoulOnSuccess?: Array<{ card: CardInstance; seat: SeatId }>;
  heldAfterResolution?: Array<{
    card: CardInstance;
    minion: MinionId;
    seat: SeatId;
    tags: string[];
    statics: PermanentStatics;
    /** Not attached if the vampire already holds one with this tag. */
    exclusiveKey?: string;
    /** "you CAN put it on" — when the bleed succeeds the player is asked;
     *  declining leaves the card in the ash heap. */
    optional?: boolean;
  }>;
  /** Combats belonging to this action's success resolution (Hedonism and
   *  ordinary rushes). Riders preserve a rush's maneuver/press credits;
   * `acting` preserves the actor for pre-combat reactions and role inversion.
   *  docs/other-vampire-modifiers-design.md; docs/directed-target-sets-design.md §3 */
  queuedCombats: Array<{
    a: MinionId;
    b: MinionId;
    outcome?: AfterCombatRider;
    riders?: RushRiders | null;
    acting?: MinionId;
  }>;
  /** The action card diablerizes (Cloak of Blood). */
  diablerie?: boolean;
  /** The acting vampire goes to torpor once the action is over (Day Operation). */
  actorToTorpor?: boolean;
  /** Seats whose Ecstasy burns the actor's blood if the bleed resolved for 0. */
  burnIfBleedZero?: number;
  /** Allies to burn after this action resolves (Cobra Fangs). */
  burnAfterResolution?: MinionId[];
  /** "Ⓓ Diablerize a vampire in torpor" (Cloak of Blood, Stealing Years) —
   *  queued like the combats above, because the diablerie's fifth step pushes
   *  the blood hunt REFERENDUM (p. 35), and a frame pushed while this action
   *  frame is still on the stack is discarded with it.
   *  docs/torpor-prey-design.md §2 */
  pendingDiablerie?: { diablerist: MinionId; victim: MinionId };
  /** "X cannot block this action" restrictions (Seduction, Visions of
   *  Gehenna) — consulted by the block-eligibility generator. */
  /** The actor cannot play cards requiring Disciplines until the action is
   *  complete (Concoction of Vitality). */
  actorNoDisciplines?: boolean;
  blockRestrictions: {
    noAllies: boolean;
    noVampires: boolean;
    noTitled: boolean;
    /** "Minions without titles cannot block this action" (Anarch Secession):
     *  an ally has no title, so it is barred too. */
    noUntitled?: boolean;
    /** "Non-zombie allies cannot block this action" (Force of Personality). */
    noNonZombieAllies?: boolean;
    cannotBlock: MinionId[];
    /** Methuselahs whose minions can no longer attempt to block. */
    barredSeats?: SeatId[];
  };
  noMoreModifiers?: boolean;
  /** Gang Tactics: the combat of a block is close and nothing changes it. */
  closeCombatLocked?: boolean;
  returnActionCard?: boolean;
  lockOnSuccess?: MinionId[];
  everyCombat?: { strength: number; prevent: number; longRange: boolean; handDamage?: number; handAggravated?: boolean };
  cancelReactionGrants?: { minion: MinionId; disciplines: string[]; bloodCost: number; source: string }[];
  blockerPenaltyGrants?: { minion: MinionId; source: string }[];
  poolOnSuccess?: { seat: SeatId; amount: number }[];
  cycle: ImpulseCycle;
}

export interface BlockAttemptFrame {
  kind: "blockAttempt";
  /** A successful block fights no combat and leaves the blocker unlocked. */
  cancelCombatUnlock?: boolean;
  /** Bear-Baiting: the block stands and the blocker stays locked, but no
   *  combat occurs (the action is blocked). */
  cancelCombatKeepLocked?: boolean;
  actionId: ActionId;
  blockerSeat: SeatId;
  blocker: MinionId;
  cycle: ImpulseCycle;
  /** Action costs imposed only after this attempt was declared. These
   *  offer a withdrawal or are charged at resolution; costs already paid
   *  at declaration are deliberately absent [LSJ 20031121-2]. */
  deferredCosts?: ActionFrame["blockCosts"];
  /** "Their block attempt fails, and they cannot attempt to block this
   *  action again" (Enchanting Gaze) — set by burning a corruption counter;
   *  resolveBlockAttempt fails it and adds the blocker to `cannotBlock`. */
  forceFail?: boolean;
  /** Control changed and this attempt became illegal: emit BlockFailed but
   *  do NOT add Enchanting Gaze's cannot-retry penalty [LSJ 20080326]. */
  failWithoutBar?: boolean;
  /** "If a vampire is currently attempting to block, they can cancel their
   *  block attempt" (Dawn Operation) — the offer, set on the attempt that
   *  is underway. A re-attempt is a NEW frame with this unset, which is
   *  what stops the offer repeating. */
  mayCancel?: boolean;
  /** The offer names "any minion" (Burning Touch), not just a vampire. */
  mayCancelAnyMinion?: boolean;
  /** The blocker took that offer. Distinct from `forceFail`: a withdrawal
   *  does not lock them and does not spend their right to attempt again
   *  (p. 25). docs/dawn-operation-design.md */
  cancelled?: boolean;
  /** "The action resolves as if unblocked instead" (Lesser Boon) — the
   *  attempt neither succeeds nor fails: no `BlockSucceeded`, so nothing
   *  that reads a successful block sees one [RTR 20080808], and the
   *  blocker is not locked. docs/boons-design.md §2 */
  asIfUnblocked?: boolean;
  /** A pseudo-minion's mandatory successful-block payoff has already fired;
   *  the frame remains open only for later effects such as Change of Target. */
  pseudoPayoffDone?: boolean;
  /** The Kiss of Ra cancels the block itself: unlike Mirror Walk, a
   *  pseudo-minion's successful-block payoff must not fire. */
  blockDoesNotHappen?: boolean;
  /** Mirror Walk charges the blocked-pool tolls when it ends the action;
   *  the successful pseudo-block path must not charge them a second time. */
  poolTollsCharged?: boolean;
  /** Pre-block tolls/triggers already fired and any resulting oust window is
   *  being settled before combat starts. */
  preBlockTollsDone?: boolean;
  /** Coterie Tactics: both vampires are locked and the blocker picked. */
  jointResolved?: boolean;
}

/**
 * The seven combat round steps (rulebook p. 29) — §5 — plus one window
 * that lives INSIDE the strike step.
 *
 * `beforeResolution` is not an eighth rulebook step. p. 30 makes strike
 * declaration ordered and public (acting minion first, then the opponent)
 * and resolution simultaneous and separate — the rulebook itself talks
 * about "another choose strike step and resolve strike step" for
 * additional strikes. The moment between the two is where a whole family
 * of cards lives: "only usable before resolution of a gun's strike",
 * which [RTR 19990105] defines as "after strikes have been declared but
 * before they resolve".
 *
 * It opens ONLY when some seat can actually use it — see
 * `openBeforeResolution`. docs/ammo-design.md §2
 */
export type CombatStep =
  | "beforeRange"
  | "range"
  | "beforeStrikes"
  | "chooseStrike"
  | "beforeResolution"
  | "damageResolution"
  | "wouldGoTorpor"
  | "afterStrikeDamage"
  | "afterDamageTaken"
  | "grantAdditionalStrikes"
  | "press"
  | "endOfRound";

/** A rider that fires once a combat frame has popped
 *  (docs/after-combat-ends-design.md §2). */
export type AfterCombatRider = (
  /** "After this round, this Blood Brother locks and enters combat with the
   *  opposing minion" (Coordinate Attacks): lock `minion` once this combat
   *  has ended and queue the new combat against `foe`.
   *  docs/coordinate-attacks-design.md */
  | { kind: "coordinateAttacks"; minion: MinionId; foe: MinionId; maneuver: boolean }
  /** "…if the range is close, this vampire inflicts N unpreventable
   *  damage on the opposing minion" (Catatonic Fear). */
  | { kind: "damage"; source: MinionId; amount: number; closeRangeOnly: boolean }
  /** "...the opposing minion burns N blood or life after combat ends (even
   *  at long range)" (Oubliette) - burned, not damage. */
  | { kind: "burnBlood"; source: MinionId; amount: number }
  /** "…put this card on this vampire" (Pass Through Shadow). */
  | { kind: "attachSelf"; minion: MinionId; seat: SeatId; cardId: CardInstanceId; name: string }
  /** "…put this card on the opposing minion" after combat ends (Unholy
   *  Penance); `minion` is the striker, who is recorded as `playedBy`. A
   *  minion can have only one card of this name. */
  | { kind: "attachOpposing"; minion: MinionId; seat: SeatId; cardId: CardInstanceId; name: string; statics: PermanentStatics }
  /** "…if this vampire was blocked, they can burn N blood to continue the
   *  action as if unblocked, with +M stealth" (Form of Mist). */
  | {
      kind: "continueAction";
      minion: MinionId;
      bloodCost: number;
      stealth: number;
      excludeBleed?: boolean;
      excludePolitical?: boolean;
    }
  /**
   * "Opposing vampire gains N blood" after the combat ends (Mercy for the
   * Weak) — "the blood gain takes place AFTER the end of combat"
   * [RTR 19970630].
   *
   * The companion ruling, "the blood is not gained if an effect CONTINUES the
   * combat" [RTR 20020501], is **not modelled and cannot currently arise**:
   * see `docs/after-combat-payoffs-design.md` §3 for why, and for what would
   * make it reachable.
   */
  | { kind: "gainBlood"; minion: MinionId; amount: number }
  /** "…is locked and does not unlock as normal on their next unlock phase"
   *  — applied after combat (Flash Grenade) [RTR 20020501]. */
  | { kind: "flashLock"; minion: MinionId }
  /** Mummify's after-combat half. */
  | { kind: "mummify"; minion: MinionId; cardId: CardInstanceId; mayLeave: boolean }
  /** "…gains blood or life equal to the amount they lost to damage this
   *  combat" (Imposing Phantasm). */
  | { kind: "regainLost"; minion: MinionId }
  /** "…if the range is close, stun the opposing minion" (Kiss of
   *  Cathari). docs/stun-design.md §5 */
  | { kind: "stun"; source: MinionId; closeRangeOnly: boolean }
  /** "After combat ends, move all the blood from this card to the
   *  opposing vampire and burn this card" (Morbidity). The recipient can
   *  have been burned during the combat — that is the case the card
   *  exists for — so the blood is simply gone and the card still burns.
   *  docs/combat-attachments-design.md §6 */
  | { kind: "returnStoredBlood"; cardId: CardInstanceId; to: MinionId }
  /** "At the end of that combat, if <who is still standing>, <payoff>" —
   *  a rider a RUSH ACTION installs on the combat it starts (Abuse of
   *  Power, Pillars Fall, Hunting the Beast). Condition and payoff travel
   *  together in one variant because the three cards are one shape.
   *  docs/rush-outcome-design.md §2 */
  | {
      kind: "outcome";
      /** The acting minion — "the opposing minion" is relative to them. */
      actor: MinionId;
      seat: SeatId;
      /** The action card that installed this. Both payoffs that ask a
       *  question raise a ChoiceFrame, which dispatches by CARD NAME, so
       *  it lives on the rider rather than on one of the effects. */
      cardId: CardInstanceId;
      name: string;
      when: OutcomeCondition;
      effect: OutcomeEffect;
    }) & { lostIfFollowupCombat?: boolean };

/** Which survivors the payoff is conditioned on. Every one is asked with
 *  `findMinion`, never `getMinion`: a combatant burned during the combat
 *  is exactly the case these cards are written for. */
/** "During that combat, this vampire gets …" — the credits a rush action
 *  fixes at announcement and hands to `pushCombat`. Each field lands in
 *  the frame slot that already owns it, so nothing new is spent or reset.
 *  docs/rush-outcome-design.md §5 */
export interface RushRiders {
  maneuver: number;
  press: number;
  /** A press usable only to continue combat (Harass). */
  continuePress?: number;
  /** "+1 strength during that combat" (Make the Misere `[pot]`). */
  strength?: number;
  /** "The opposing minion cannot strike: combat ends during the first
   *  round" (Hunter's Mark superior) — the combat-scoped sibling of
   *  `PermanentStatics.opposingCannotCombatEnds`. */
  noCombatEndsFirstRound?: boolean;
  /** "Set the range for the first round of that combat to close" (Charge
   *  of the Buffalo [spi]) — the range is set, so the determine-range step
   *  is skipped, exactly like a blocker's `setRange` rider. */
  setRange?: "close" | "long";
  /** "This acting vampire's initial strike during that round is strike:
   *  hand strike at +N damage" (Charge of the Buffalo [spi]/[SPI]) — the
   *  acting side's forced initial hand strike, `forcedHandStrike` below. */
  forcedHandStrike?: number;
  /** "May prevent up to X damage during that combat" (Coagulated Entity
   *  [SAN]) — a combat-long prevention credit for the acting vampire. */
  prevent?: number;
  /** "…gets an optional maneuver on the first round of combat"
   *  (Coordinate Attacks [SAN]) — a first-round credit, not combat-long. */
  firstRoundManeuver?: number;
  /** "The first round of combat, the opposing minion cannot play any strike
   *  cards" (Coordinate Attacks). */
  noOpposingStrikeCardsFirstRound?: boolean;
  /** "The first round of this new combat, the ACTING minion cannot strike"
   *  (Fast Reaction) — a first-round bar on the acting side (G00093). */
  actingCannotStrikeFirstRound?: boolean;
  /** "…with an optional press" for the OPPOSING minion (Fast Reaction [AUS]). */
  opposingPress?: number;
  /** Hidden Lurker: "the blocking minion cannot strike" in the first round,
   *  and "[OBF] with an optional press" for the minion that entered combat. */
  opposingCannotStrikeFirstRound?: boolean;
  actingPress?: number;
  /** "…an optional maneuver or press in that combat" for the OPPOSING
   *  minion — one credit usable as either (Follow the Blood). */
  opposingManeuverOrPress?: number;
}

export type OutcomeCondition =
  /** "if only one combatant is ready" (Abuse of Power) — EITHER one; the
   *  card names no exception (docs/rush-outcome-design.md §3). */
  | "oneCombatantReady"
  /** "if the opposing vampire is not ready" (Pillars Fall). */
  | "opposingNotReady"
  /** "if this vampire is ready and the opposing vampire is not"
   *  (Hunting the Beast superior). */
  | "actorReadyOpposingNot"
  /** "If the acting vampire is STILL READY at the end of combat" (Yawp
   *  Court) — the mirror of opposingNotReady: the ambush did not work,
   *  and the price is paid for trying.
   *  docs/crypt-and-uncontrolled-design.md §5 */
  | "opposingStillReady";

export type OutcomeEffect =
  /** "…the controller of the opposing minion burns N pool". */
  | { kind: "burnOpposingControllerPool"; amount: number }
  /** "…you can put this card on this acting vampire" — optional, so it is
   *  raised as a ChoiceFrame (§4). */
  | { kind: "attachToActor"; statics: PermanentStatics; tags: string[] }
  /** "…add N blood to a <clan> in your uncontrolled region" — automatic
   *  when there is exactly one recipient, a ChoiceFrame when several
   *  (the Brujah Debate precedent). */
  | { kind: "bloodToUncontrolled"; amount: number; clan?: string }
  /** "…that ready vampire gains blood equal to the opposing vampire
   *  capacity from the blood bank" (Games of Instinct). */
  | { kind: "readyGainsOpposingCapacity" }
  /** "If only one is ready at the end of that combat, he or she gains N
   *  blood" (Taunt the Caged Beast [ANI]) — the ready survivor, either
   *  side. */
  | { kind: "readyGainsBlood"; amount: number }
  /** "…the \<sect\> vampire takes N ENVIRONMENTAL damage" (Yawp Court) —
   *  the actor takes it, and a null source is what "environmental" has
   *  meant since Daring the Dawn.
   *  docs/crypt-and-uncontrolled-design.md §5 */
  | { kind: "selfDamage"; amount: number };

export interface PendingDamage {
  /** Blade Clot cards that already moved a counter for this damage
   *  ("you may move a clot counter" — once per card per hit). */
  clotMovedBy?: CardInstanceId[];
  /** Strike at the True Flesh: no card may prevent it. */
  onlyEquipmentPrevents?: boolean;
  /** "If this minion is still ready…" (Shoulder Drop). */
  requiresSourceReady?: boolean;
  /** "This damage cannot be prevented by equipment". */
  noEquipmentPrevent?: boolean;
  /** The weapon in play whose strike this is. */
  weaponCard?: CardInstanceId;
  minion: MinionId;
  /** A Target Retainer strike: this packet damages `retainer` (attached to
   *  `minion`), not the minion itself. */
  retainer?: CardInstanceId;
  amount: number;
  source: MinionId | null;
  /** Inflicted by a retainer (environmental, but not anybody's strike). */
  fromRetainer?: boolean;
  /** Inflicted at the same time as the strike damage, so one instantaneous
   *  prevention card covers both (Tunnel Runner's bite) [ANK 20200517-2]. */
  withStrike?: boolean;
  /** This packet is damage from a minion's strike, not environmental,
   *  retainer, or other damage that happens during strike resolution. */
  fromStrike?: boolean;
  /** Damage a strike card inflicts AFTER combat ends (Catatonic Fear): the
   *  combat frame is gone, but the victim's reduction of the opposing
   *  minion's damage still applies [LSJ 20080630] [ANK 20170111]. */
  afterCombatStrike?: boolean;
  /** Ranged strike packet, retained for Abyssal Hunter's burn even if the
   *  strike has already left the frame by prevention time. */
  ranged?: boolean;
  /** Aggravated damage can't be mended and burns a wounded vampire
   *  (p. 34). */
  aggravated: boolean;
  /** Ahriman's Demesne superior replaces this packet's torpor with a burn. */
  burnInsteadOfTorpor?: boolean;
  /** "This damage cannot be prevented by cards requiring Fortitude
   *  [for]" (Blood Fury, Soul Burn) — KRCG discipline abbreviations. A
   *  prevention card whose chosen mode requires any of these is not
   *  OFFERED; this is a gate on options, not on the op.
   *  docs/discipline-filtered-design.md §3 */
  noPreventBy?: string[];
  /** "Only preventable by cards requiring Fortitude [for] or Visceratika
   *  [vis]" (Death of the Drum) - the whitelist mirror of `noPreventBy`. */
  preventOnlyBy?: string[];
  /** "N unpreventable environmental damage" (Weather Control). The
   *  damage-resolution window contains nothing but prevention, so such an
   *  item has no decision in it and is applied in `drainAutoPrevented`
   *  rather than opening a window whose only option is Pass.
   *  docs/round-recurring-combat-design.md §4 */
  unpreventable?: boolean;
  /** "…and each retainer on them take N damage" (Weather Control) — the
   *  retainer life is burned when this packet is actually applied, not
   *  when it is queued, so the before-range window can still remove a
   *  retainer before the damage is mended. docs/prerange-damage-window-design.md */
  retainerBurns?: Array<{ cardId: CardInstanceId; amount: number }>;
  /** This damage came from a GUN strike (Kevlar Vest prevents 2 of it,
   *  and 1 of anything else). Set at the push chokepoint rather than
   *  recomputed in the prevention window, because the strike may have
   *  been replaced by then — a fact about an item belongs on the item.
   *  docs/last-combat-design.md §5 */
  fromGun?: boolean;
  /** This damage came from a HAND strike — the question Forearm Block
   *  asks ("prevent 2 damage from the opposing minion's next hand
   *  strike"). Read off `strike.source`, so a melee weapon is not one.
   *  docs/first-strike-cards-design.md §2 */
  fromHandStrike?: boolean;
  /** Mending this packet costs twice the blood (Sword of Nuln). */
  doubleMend?: boolean;
  /** The packet as it stood before any prevention, and how much of it
   *  cards requiring Fortitude took off (Poker). */
  original?: number;
  fortitudePrevented?: number;
  /** Damage from a melee-weapon strike; Twisting the Knife applies only
   *  to hand and melee strikes, not ranged firearms. */
  fromMeleeWeaponStrike?: boolean;
  /** Identity of the resolution phase that created this strike packet. */
  strikePhase?: number;
  /** The extra point from Twisting the Knife must not recursively open its
   *  own post-strike trigger. */
  fromTwistingTheKnife?: boolean;
  /**
   * "This vampire treats all aggravated damage from the opposing minion's
   * STRIKE as normal damage" (Adaptability basic) — recorded on the ITEM,
   * because the card's scope is one strike where Skin of Night's is the
   * whole round.
   *
   * Like the round-scoped version this does NOT clear `aggravated`: a card
   * that prevents only non-aggravated damage still cannot touch this
   * [LSJ 20040812-2]. Only `applyResolvedDamage` asks.
   * docs/aggravated-damage-design.md §3
   */
  treatAsNormal?: boolean;
}

/**
 * "This combat, <the opposing minion | both combatants> take N damage
 * each round" (Carrion Crows, Weather Control) — the combat-card form of
 * the retainer static `combatRoundDamage`, which says the same sentence
 * from a card in play. docs/round-recurring-combat-design.md §3
 */
export interface CombatRoundDamageRider {
  /** Whose card granted it — "the opposing minion" is relative to them. */
  from: "acting" | "opposing";
  /** "the opposing minion" (Carrion Crows) vs "both combatants and each
   *  retainer on them" (Weather Control). */
  targets: "opposing" | "both";
  amount: number;
  /** "1R": a ranged environmental damage applies at any range; a
   *  non-ranged one only at close range, like retainer output (p. 31). */
  ranged: boolean;
  /** "during normal strike resolution" (Carrion Crows) vs "before range
   *  is determined each round" (Weather Control). */
  when: "beforeRange" | "strikeResolution";
  /** "…and each retainer on them" — retainer life is carried on the
   *  victim's PendingDamage and burned when that packet resolves. */
  retainers?: boolean;
  unpreventable?: boolean;
  once?: boolean;
  inflictedByMinion?: boolean;
  /** A named source that is not one of the combatants (Gianna). */
  source?: MinionId;
  /** "…but the amount is increased by 1 in each subsequent round"
   *  (Weather Control superior) — `amount + (round - startRound)`. */
  escalate?: boolean;
  /** The round the rider was installed in; the baseline `escalate`
   *  counts from, so the amount stays a pure function of the frame. */
  startRound: number;
}

/** A chosen strike — the default hand strike, one set by a strike card,
 *  or a weapon's strike. */
export interface Strike {
  /** Eye of Unforgiving Heaven: damage only vampires and demons, retainers
   *  included. */
  sunSweep?: boolean;
  /** Body of Sun: the same aggravated damage lands on the striker (unless
   *  `striker` is false) and on every retainer of both combatants. */
  sharedDamage?: { amount: number; striker: boolean };
  /** Hálito Negro: damage on every retainer of the OPPOSING minion, unless
   *  that minion dodged. */
  retainerDamage?: number;
  pressOnUndodged?: boolean;
  parry?: number;
  moveToVictim?: boolean;
  /** A dodge that is also a hand strike (Stutter-Step [CEL]). */
  alsoHand?: boolean;
  /** No strike was made: declined, or the minion may not strike. */
  declined?: boolean;
  /** A strike CARD already paid this strike's surcharge through `priceOf`;
   *  `payStrikeTaxes` must not charge it a second time. */
  strikeTaxCharged?: boolean;
  noPreventEquipment?: boolean;
  nullifyFoeWeapons?: boolean;
  incapacitateTags?: string[];
  foeCannotStrikeAfter?: boolean;
  ifDodged?: { selfDamage: number; foePress: number };
  /** This weapon gets +1 damage for each counter on it. */
  perCounterDamage?: boolean;
  /** A strike granted by a card that requires Potence, so it is one of
   *  "the strikes that require Potence" (Heroic Might, LSJ 20081120-2). */
  potenceStrike?: boolean;
  /** "Burn N life from that <creature>" instead of inflicting damage. */
  burnVictimLife?: number;
  source: "hand" | "card" | "weapon" | "ability";
  /** True when a combat card declares a hand strike instead of replacing it. */
  handStrike?: boolean;
  /** Card name when not a plain hand strike. */
  name: string | null;
  /** Added to effective strength for hand-based damage (Roundhouse). */
  handBonus: number;
  /** Fixed damage (weapons) — replaces strength-based damage. */
  damage: number | null;
  /** Ranged strikes work at any range (p. 30); hand-based only at close. */
  ranged: boolean;
  /** "Strike: combat ends" — resolves before all other strikes (p. 33). */
  combatEnds: boolean;
  /** Rider: unlock the striking vampire before combat ends (Majesty sup.). */
  unlockSelf: boolean;
  /** "Strike: dodge" — deals no damage, cancels the effects of the
   *  opposing strike on this minion (not retainer/environmental damage,
   *  not combat-ends); effective at any range (p. 33). */
  dodge: boolean;
  /** Necrosis: on a resolved, undodged close-range strike, schedule
   * environmental damage for the press step. Bound to this strike, not
   * the whole round, so additional strikes and first strike stay distinct. */
  pressStepDamageOnClose?: { amount: number; vampireOnly: boolean; combat?: boolean };
  /** Damage this strike inflicts is aggravated (p. 34). */
  aggravated: boolean;
  /** Ahriman's Demesne superior replaces torpor with a burn. */
  burnInsteadOfTorpor?: boolean;
  /** This strike's damage cannot be prevented. */
  unpreventable?: boolean;
  /** "This strike CANNOT BE DODGED" (Dust Up) — a property of the blow,
   *  not of the round. It defeats only the dodge's cancellation of THIS
   *  strike; everything else about the dodge is unchanged.
   *  docs/last-combat-design.md §1 */
  undodgeable?: boolean;
  /** "Burn a RETAINER employed by the opposing minion" (Mask
   *  Empathy [pre]) — a strike that deals no damage but burns one of
   *  the opposing minion's attached retainers, chosen in the option id.
   *  docs/equipment-stripping-design.md §2 */
  burnRetainer?: CardInstanceId;
  /** "Strike: burn the opposing non-wraith ally" (Autonomic Mastery [dom]). */
  burnVictimAlly?: boolean;
  /** "Combat ends after this strike resolves, unless it is dodged"
   *  (Autonomic Mastery [DOM]). */
  endsCombatUnlessDodged?: boolean;
  /** Combat ends after this strike resolves, dodged or not (Anesthetic Touch). */
  endsCombatAfterStrike?: boolean;
  /** "Strike: steal N blood" — moves N blood/life from the victim to the
   *  striker instead of dealing damage (p. 33); ranged. 0 = not a steal. */
  stealBlood: number;
  /** "Steal 1 master: Discipline card from the opposing vampire" (Absorb
   *  the Mind superior). Resolved by a ChoiceFrame when several are legal. */
  stealDiscipline?: boolean;
  /** "Strike: put this card on the opposing minion with N counters"
   *  (Touch of Oblivion) — the played card becomes an entry on the
   *  victim when the strike resolves (docs/counter-sinks-design.md). */
  attachToVictim?: {
    cardId: CardInstanceId;
    name: string;
    counters?: number;
    counterSink?: PermanentCounterSink;
    controller: SeatId;
    /** Statics the attached card grants its (unwilling) bearer. */
    statics?: PermanentStatics;
    /** "During their unlock phase, the attached minion burns 1 blood or
     *  life" (Sculpt the Flesh superior) — blood for a vampire, life for
     *  an ally (p. 22). docs/combat-attachments-design.md §1 */
    bearerUnlockBurn?: number;
    /** Extra tags the entry carries, so a counter-play clause
     *  (`vulnerableTo`) can find it. */
    tags?: string[];
    onePerBearer?: boolean;
    burnIfTags?: string[];
    /** Chave de Braço: attach at the END of the round, if close and more damage was inflicted. */
    atRoundEnd?: boolean;
  };
  /** "Strike: burn one Master Discipline card" (Weakness). */
  burnDiscipline?: boolean;
  /** Played through Blood of the Cobra [QUI]: "use that strike as if it
   *  were ranged … this strike is not a hand strike". */
  asRangedCopy?: boolean;
  /** "For each damage inflicted by this strike (even if prevented), burn
   *  1 counter from this card" (Weighted Walking Stick) — the card whose
   *  counters this strike spends. */
  depletesCard?: CardInstanceId;
  /** "Strike: … WITH FIRST STRIKE" (Quick Jab) — this strike resolves
   *  before a normal one (p. 33). One of three sources, all folded by
   *  `hasFirstStrike`. docs/first-strike-design.md §1 */
  firstStrike?: boolean;
  /** "If more than N damage is inflicted with this strike, IGNORE THE
   *  EXCESS" (Quick Jab) — a ceiling on what the strike inflicts, applied
   *  before the damage packet exists. docs/first-strike-cards-design.md §1 */
  capDamage?: number;
  /** This weapon strike's damage is aggravated against these clans. */
  aggravatedVsClans?: string[];
  /** "Vampires must spend twice the normal amount of blood to heal the
   *  damage" (Sword of Nuln). */
  doubleMend?: boolean;
  /** "Strike: send the opposing vampire to torpor. This card is transferred
   *  to that vampire" (Rowan Ring). */
  torporVictim?: boolean;
  /** Burns 1 blood and 1 capacity instead of doing damage (Elixir). */
  drain?: boolean;
  /** "Strike: put 1 corruption counter on the opposing minion" (Contagion
   *  [DAI]): the card whose controller owns the counter. A dodge cancels it
   *  [ANK 20200909, LSJ 20040130]. docs/contagion-design.md §3 */
  corruptFrom?: CardInstanceId;
  /** A separate packet of normal damage in the same strike (Eruption of Vitae). */
  extraNormalDamage?: number;
  /** Cobra Fangs' on-damage riders. */
  onDamage?: { burnAlly: boolean; torporVampire?: boolean };
  /** A vampire damaged by this strike misses their next unlock. */
  noUnlockOnDamage?: boolean;
  /** Flash Grenade's after-combat lock. */
  flash?: boolean;
  /** "BURN AFTER USE" (Grenade and friends) — burn `weaponCard` when this
   *  strike RESOLVES. Not when it is chosen: *"does not burn if combat
   *  ends before it resolves"* [LSJ 19981006].
   *  docs/one-shot-weapons-design.md §1 */
  burnWeaponAfterStrike?: boolean;
  /** "If this weapon is used at close range, the minion with this weapon
   *  takes N damage" (Grenade) — environmental damage on the STRIKER
   *  [LSJ 19970801]. docs/one-shot-weapons-design.md §2 */
  bearerSelfDamage?: {
    amount: number;
    aggravated: boolean;
    /** "…during strike resolution when striking with this gun" (Zip Gun)
     *  — no range condition at all, where Grenade's is close-range only. */
    anyRange?: boolean;
    /** "…but only once each combat" (Zip Gun). Recorded on the frame
     *  rather than counted off `gunUses`, which is incremented at
     *  DECLARATION: a first strike that never resolves would otherwise
     *  spend the one use. docs/armed-mid-combat-design.md §3 */
    oncePerCombat?: boolean;
  };
  /** "RANGED STRIKE: put this card on THIS minion" (Molotov Cocktail) —
   *  `attachToVictim` pointing the other way. It lands where the one-shot
   *  weapon riders do, on the striker's own side of the table, so a dodge
   *  does not cancel it (p. 33) but a combat that ends first does
   *  [ANK 20200203-1]. docs/armed-mid-combat-design.md §2 */
  attachToSelf?: {
    cardId: CardInstanceId;
    name: string;
    controller: SeatId;
    statics?: PermanentStatics;
    tags?: string[];
  };
  /** Non-damage, close-range incapacitating strike. True hits either kind
   *  (Touch of Oblivion); a string restricts the victim (Entombment).
   *  A dodge cancels it (p. 33). */
  incapacitate?: boolean | "ally" | "vampire";
  /** "Strike: burn equipment" (Heroic Might) — a strike that destroys
   *  rather than damages: it inflicts nothing and burns the named
   *  equipment card on the opposing minion, chosen at strike time so it
   *  rides in the option id. docs/action-attachments-design.md §4 */
  burnEquipment?: CardInstanceId;
  /** "Strike: STEAL weapon" (Fast Hands) — the equipment moves to the
   *  striker instead of leaving play, so it keeps its counters and its lock
   *  state. docs/equipment-stripping-design.md §3 */
  stealEquipment?: CardInstanceId;
  /** "Damage from this strike cannot be prevented by cards requiring
   *  Fortitude [for]" — carried onto the PendingDamage this strike
   *  inflicts. docs/discipline-filtered-design.md §3 */
  noPreventBy?: string[];
  /** Smite: this strike burns electronic equipment on both combatants,
   *  dodged or not. */
  burnElectronics?: boolean;
  /** Psychic Assault: nothing can make this strike's damage aggravated. */
  neverAggravated?: boolean;
  /** Death of the Drum: only these Disciplines' cards may prevent it. */
  preventOnlyBy?: string[];
  /** Stunt Cycle: points left to prevent from the opposing strike that
   *  resolves against this one. Goes away with the strike. */
  preventFoeStrike?: number;
  /** Stunt Cycle: a victim with [cel] may burn 1 blood to prevent all of it. */
  celerityEscape?: boolean;
  /** "...unlock the opposing minion before combat ends" (Meld with the
   *  Land) - a rider on a combat-ends strike. */
  unlockFoe?: boolean;
  /** "...and the opposing vampire does not unlock as normal during their
   *  next unlock phase" (Coma superior) - on an incapacitating strike. */
  incapacitateNoUnlock?: boolean;
  /**
   * The weapon card this strike came from, when it came from one.
   *
   * `name` was enough while nothing needed to tell two copies apart.
   * Ammo does: it goes on ONE gun ("no more than one ammo card can be
   * used on a gun each combat"), and two minions in the same combat can
   * each carry a .44 Magnum. `isGunStrike` searched by name and took the
   * first match, which is the same bug waiting for a second copy.
   * docs/ammo-design.md §3
   */
  weaponCard?: CardInstanceId;
}

export const HAND_STRIKE: Strike = {
  source: "hand",
  name: null,
  handBonus: 0,
  damage: null,
  ranged: false,
  combatEnds: false,
  unlockSelf: false,
  dodge: false,
  aggravated: false,
  stealBlood: 0,
};

/**
 * What one ammo card does to the gun it was loaded into
 * (docs/ammo-design.md §4).
 *
 * Every field is "for the remainder of this combat", because that is what
 * all five ammo cards say. Read at INFLICTION — the one chokepoint where
 * a strike becomes pending damage — rather than stamped onto the Strike
 * when the ammo is played: the strike for round 3 does not exist yet when
 * the ammo is loaded in round 1, so stamping would mean writing the same
 * rule at two sites and one of them would learn a case the other did not.
 */
/**
 * The consequence half of an aim card, held until the strike it was
 * played on actually inflicts damage. docs/aim-design.md §2
 *
 * Every field is one printed clause. They live on one record rather than
 * one flag each because all five aim cards share the same trigger, and a
 * trigger written five times is a trigger that will one day be written
 * four times.
 */
export interface AimRider {
  cardName: string;
  cardId: CardInstanceId;
  /** Who played it — the seat that answers any choice the rider raises. */
  seat: SeatId;
  /** "They take +N damage from this strike" (Target Vitals). */
  damage?: number;
  /** "…they cannot press this round" (Target Vitals, Target Head). */
  barPress?: boolean;
  /** "…cannot use any additional strikes … this round" (Target Head). */
  barAdditionalStrikes?: boolean;
  /** "…and you may set the range for the next round" (Target Head). */
  setRangeNextRound?: boolean;
  /** "…he or she gets -N strength this action" (Target Hand). */
  strengthPenalty?: number;
  /** "…and you may destroy a weapon he or she has" (Target Hand). */
  destroyWeapon?: boolean;
  /** "…may use maneuvers or presses only if they require …" (Target Leg). */
  moveDisciplines?: string[];
}

export interface AmmoLoad {
  /** The ammo card itself, for the log and for the one-per-gun rule. */
  cardId: CardInstanceId;
  name: string;
  /** Glaser's "not usable the first time the gun is used in a given
   *  combat" — a LOAD-TIME gate rather than an effect, carried on the
   *  load so the hand path and Magazine read it off one object rather
   *  than each keeping their own copy.
   *  docs/before-range-attachments-design.md §4 */
  minGunUses?: number;
  /**
   * Added to the gun's damage, in the SAME properties as the base damage
   * ("additional damage inherits all of the properties of the base
   * damage", [TOM 19960225]). Manstopper +1, Glaser +2.
   */
  damage?: number;
  /** Scattershot: "+2 damage at close range and -2 damage at long range".
   *  Replaces `damage` when the range matches. */
  damageByRange?: { close: number; long: number };
  /**
   * A SEPARATE aggravated component (Dragon's Breath Rounds).
   *
   * Not `damage` plus an aggravated flag: [LSJ 20030419-2] says it "does
   * not make the gun base damage aggravated", so a 2R gun with Dragon's
   * Breath inflicts 2 normal AND 2 aggravated — two pending damages,
   * which `resolveStrikes` already sorts normal-before-aggravated (p. 34).
   */
  aggravatedDamage?: number;
  /** Dragon's Breath: "burn the gun after strike resolution". Not burned
   *  if combat ends before the strike resolves ([LSJ 19981006]), which
   *  falls out of doing it at infliction. */
  burnGunAfterStrike?: boolean;
  /** Caseless Rounds: "once each round when the bearer strikes with this
   *  gun, the bearer gets an optional additional strike (limited), only
   *  usable to strike with this gun" — the AK-47 rider, from a card. */
  additionalStrikeSelf?: boolean;
  /** Caseless is "once each round"; this is the round it last fired in,
   *  so a gun struck twice in one round grants one extra strike. */
  additionalStrikeRound?: number;
}

export interface CombatFrame {
  kind: "combat";
  /** Psyche!: the next combat starts after this combat's aftermath. */
  queuedFollowupCombat?: { acting: MinionId; opposing: MinionId; via?: "psyche" | "endsThenEnters" };
  acting: MinionId;
  actingSeat: SeatId;
  opposing: MinionId;
  opposingSeat: SeatId;
  /** Roles after announcement-time effects such as Deep Song, but before a
   * continuous attachment override. Kept so removing that override restores
   * exactly the underlying rule, not necessarily the physical action actor.
   * Optional for old saves. docs/combat-role-overrides-design.md §1 */
  roleBase?: { acting: MinionId; actingSeat: SeatId; opposing: MinionId; opposingSeat: SeatId };
  /** The active continuous override and the controller receiving its hand
   * bonus. Presence is reconciled against the attachment on every settle. */
  roleOverride?: { cardId: CardInstanceId; bearer: MinionId; seat: SeatId };
  /** The combatants' kinds when this combat began. A burned combatant is no
   *  longer on the board at end of round, but Taste of Vitae must still
   *  distinguish a burned vampire (legal [LSJ 20031201-2]) from a burned
   *  ally (illegal [PIB 20121028]). Optional for previously saved frames;
   *  every newly pushed combat records it. docs/taste-of-vitae-design.md */
  combatantKinds?: { acting: MinionKind; opposing: MinionKind };
  /** The combatants' capacities when this combat began — a combatant burned
   *  during the combat still had one (Games of Instinct). */
  combatantCapacities?: { acting: number; opposing: number };
  /** True when this combat arose from a successful block (the `opposing`
   *  minion is the blocker) — Cats' Guidance / Forced Vigilance's "a vampire
   *  who has blocked" post-block-resolution window keys off this. */
  fromBlock: boolean;
  /** Card instances attached to the blocker at the moment it blocked
   *  (only on a block combat). Sniper Rifle reads it [LSJ 20021028]. */
  equippedAtBlock?: CardInstanceId[];
  /** The minion whose successful ACTION entered this combat — the actor of
   *  a rush, even when the roles are inverted (Deep Song superior makes the
   *  target the acting minion). Absent for a block and for a combat a card
   *  queued. Bravo reads it. docs/archetypes-design.md §7 */
  rushBy?: MinionId;
  /** Combatants that left the ready region DURING this combat, burned or
   *  sent straight to torpor, in order. Written at the one combat-leave
   *  site, so a frame-scoped answer dies with the frame. `by` is the
   *  combatant whose strike did it, or null for anything else (a
   *  retainer, environmental damage, a card) — Sociopath pays only for
   *  its own vampire's (owner ruling 2026-10-23). docs/archetypes-design.md §7 */
  leftReady?: { minion: MinionId; by: MinionId | null }[];
  round: number;
  /** Monotonic strike-resolution phase id; additional strikes and first/second-strike phases are distinct. */
  strikePhaseId: number;
  /** The just-resolved qualifying strike damage, awaiting any post-damage rider. */
  afterStrikeDamage?: PendingDamage;
  /** Damage just successfully inflicted on a vampire, awaiting that
   *  vampire's own "only usable when damage is inflicted on this vampire"
   *  cards (Lessons in the Steel). docs/damage-taken-window-design.md */
  afterDamageTaken?: PendingDamage;
  /** Vampires to be locked and sent to torpor when this combat is really over
   *  — dropped if it continues instead (Rötschreck [RTR 20020501]). */
  frightened?: MinionId[];
  /** Vampires whose torpor arrival is deferred until this combat ends. */
  deferredTorpor?: Array<{ minion: MinionId; by: MinionId | null; threeCardlessRounds?: boolean }>;
  /** Direct strike-induced torpor effects awaiting the optional torpor-delay window. */
  pendingStrikeTorpor?: Array<{ minion: MinionId; source: MinionId | null }>;
  torporNoCardRounds?: number;
  step: CombatStep;
  range: Range;
  /** Alternation protocol for maneuvers/presses: "cannot play two in a
   *  row"; two consecutive declines settle the step (p. 29, p. 32). */
  awaiting: "acting" | "opposing";
  declines: number;
  strikes: { acting: Strike | null; opposing: Strike | null };
  /** "If the opposing minion's strike successfully inflicts any damage on
   *  THIS minion this round, the opposing minion gets an optional press"
   *  (Backstep). One entry per card played, spent when the damage lands.
   *  `round` is carried so a rider installed in round 2 cannot pay out in
   *  round 3 — press credits reset each round, but the RIDER would not.
   *  docs/cancel-in-combat-design.md §4 */
  pressIfDamaged?: Array<{ minion: MinionId; round: number }>;
  /** Weapons whose "the bearer takes N damage, ONLY ONCE EACH COMBAT"
   *  rider has already fired (Zip Gun). Keyed on the card instance, like
   *  `weapon.usableOnce`: two Zip Guns are two separate riders.
   *  docs/armed-mid-combat-design.md §3 */
  bearerSelfDamageDone?: CardInstanceId[];
  /** "normal" = the round's first strike pair; "additional" = an extra
   *  strike sub-round where only minions with additional strikes strike
   *  (p. 32). */
  strikeRound: "normal" | "additional";
  /** Pending additional strikes granted this round (Blur etc.) — each is
   *  performed in an "additional" sub-round, then decremented. */
  additionalStrikes: { acting: number; opposing: number };
  /** "1 ADDITIONAL STRIKE: DODGE" (Wind Dance superior) — the extra
   *  sub-round's strike is not a free choice, it is the strike the card
   *  names. Held per side and consumed with the additional strike it
   *  belongs to; while set, the `chooseStrike` step offers that strike
   *  and nothing else, so nothing has to enforce it again at resolution.
   *
   *  Distinct from `grantedStrikes`, which ADDS an option to an ordinary
   *  choice (Treasured Samadji's "can strike: dodge"). This one REPLACES
   *  the choice (docs/ledger-closeout.md §3). */
  forcedAdditionalStrike: { acting: StrikeKind | null; opposing: StrikeKind | null };
  /** "…1 additional strike: hand strike AT +N DAMAGE" (Meia Lua superior) — the
   *  bonus belongs to the forced extra hand strike alone, so it is not a
   *  round-wide `handStrikeDamageBonus`. Spent with the strike it came with. */
  forcedAdditionalHandBonus?: { acting: number; opposing: number };
  /** "A minion cannot use more than one card or effect to gain additional
   *  strikes per round" (p. 32) — the "(limited)" source is spent. */
  usedLimitedAddl: { acting: boolean; opposing: boolean };
  /** The pending additional strike is OPTIONAL (AK-47, Caseless Rounds: "they
   *  get an optional additional strike"). While set, the striker may decline
   *  it, striking with no damage, in the additional sub-round. */
  optionalAdditionalStrike?: { acting: boolean; opposing: boolean };
  /** An optional limited additional strike from a card in play (Torque, AK-47) not used yet: it holds NO limited
   *  slot until the additional sub-round starts, so a card with a limited additional strike played first takes
   *  its place ("a minion cannot USE more than one source…", rulebook "Limited"; owner report 2026-12-30:
   *  Torque could not play Dust Up [cel]). */
  optionalLimitedPending?: { acting: boolean; opposing: boolean };
  /** Has the post-first-pair additional-strike grant window been completed
   *  for this round? Additional strikes may only be GAINED after the first
   *  pair resolves (p. 32), not before it. */
  additionalStrikesGranted?: boolean;
  /** "Gets a strength of N this combat" (Torn Signpost) — frame-local so
   *  it reverts automatically when combat ends. */
  strengthOverride: { acting: number | null; opposing: number | null };
  /** "This combat, you get +1 hand size" (Rage of Apedemak). Frame-local
   *  for the same reason as `strengthOverride`, and the expiry runs where
   *  `notifyCombatEnded` does — after the pop, at the engine's single
   *  `CombatEnded` site. docs/temporary-hand-size-design.md §3 */
  handSizeBonus?: HandSizeGrant[];
  /** Last Raptor-style derived hand-size penalty reconciled with the physical
   *  hand (p. 7). Bookkeeping only: `handSizeOf` still derives the live value
   *  from combatants' statics. The delta tells settle() whether to discard or
   *  draw when a retainer/combat starts or ends [LSJ 20030530]. */
  handSizePenaltySync?: Partial<Record<SeatId, {
    amount: number;
    cardName: string;
    cardId: CardInstanceId;
  }>>;
  /** Additive "gets +N strength this combat" (Form of the Wolf) — stacks
   *  on top of the printed strength or the override, whole-combat scope. */
  strengthBonus: { acting: number; opposing: number };
  /** "Before range is determined during the first round, this vampire can
   *  gain +N strength that combat" (Show of Force). Zero after it is taken. */
  optionalStrengthFirstRound?: number;
  /** Combat-long bonus to hand-strike damage, not to strength or weapons. */
  handStrikeDamageBonus?: { acting: number; opposing: number };
  strikeDamageBonus?: { acting: number; opposing: number };
  frenzyHandStrikeDamage?: { acting: number; opposing: number };
  /** "THIS ROUND, this vampire gets +1 strength" (Obedient Flesh) — reset
   *  when a new round begins, unlike strengthBonus. */
  strengthBonusRound: { acting: number; opposing: number };
  /** "Gain +N strength each round for the remainder of combat" — each rider
   *  records the round it began so later rounds scale from that point. */
  strengthBonusPerRound?: Array<{ side: "acting" | "opposing"; amount: number; startRound: number }>;
  /** Extra damage applied only to damaging strike cards requiring Potence. */
  potenceStrikeDamageBonus?: { acting: number; opposing: number };
  /** "Damage from this vampire's hand strikes is aggravated this round"
   *  (Claws of the Dead, Wolf Claws) — per-round, reset each round. */
  handStrikesAggravated: { acting: boolean; opposing: boolean };
  /**
   * "This vampire treats aggravated damage as normal damage for the
   * remainder of this round" (Skin of Night) — the MINIONS doing the
   * treating, reset each round beside `handStrikesAggravated`.
   *
   * Keyed by minion rather than by side, unlike its neighbours: a
   * retainer takes damage in the same window as the vampire it is on, and
   * a side-keyed flag would convert the retainer's damage too.
   * docs/armour-design.md §3
   */
  aggravatedAsNormalRound?: MinionId[];
  aggravatedAsNormalCombat?: MinionId[];
  /**
   * "This vampire's strikes may not be dodged THIS ROUND" (Sanguinary Wind) —
   * per side, reset each round. The round-scoped sibling of
   * `PermanentStatics.strikesUndodgeable` and of `Strike.undodgeable`, and the
   * third source the one read in `resolveStrikes` now folds together.
   *
   * It does NOT stop the opponent choosing a dodge — "the dodge just has no
   * effect" [LSJ 20030902-2] — which is exactly what the existing read does.
   * docs/round-sequencing-design.md §3
   */
  strikesUndodgeableRound?: { acting: boolean; opposing: boolean };
  /**
   * "Instead, the OPPOSING minion chooses his or her strike first" (Rapid
   * Thought superior) — the acting minion chooses first by default (p. 30),
   * and this flips it for the round.
   * docs/round-sequencing-design.md §2
   */
  opposingChoosesFirst?: boolean;
  /**
   * "…and IF ANOTHER ROUND of combat starts, you get +2 hand size for the
   * remainder of combat" (Relentless Pursuit superior) — owed to a seat, paid
   * at the round boundary. The grant itself is the ordinary combat-frame
   * `handSizeBonus`; what is deferred is only whether it happens.
   * docs/round-sequencing-design.md §4
   */
  handSizeOnNextRound?: { seat: SeatId; amount: number }[];
  /**
   * "For the remainder of this COMBAT, this vampire's hand damage is
   * aggravated" (Bone Spur superior) — the combat-long sibling of
   * `handStrikesAggravated`, which is reset every round. Two fields rather
   * than one with a scope, the `firstStrikeRound` / `firstStrikeNextRound`
   * precedent: the round boundary clears one and not the other.
   * docs/aggravated-damage-design.md §2
   */
  handStrikesAggravatedCombat?: { acting: boolean; opposing: boolean };
  /** "…hand and melee weapon strikes aggravated this combat" (Blood Agony superior). */
  meleeStrikesAggravatedCombat?: { acting: boolean; opposing: boolean };
  /** Combat-long bonuses a minion holds on ONE of its weapons (Sword of the
   *  Righteous), read at strike resolution. docs/weapon-rider-design.md */
  weaponRiders?: Array<{ minion: MinionId; weapon: CardInstanceId; damage: number; aggravated: boolean }>;
  /** One-shot Blood Agony basic rider, consumed by the next qualifying hand/melee strike. */
  nextHandOrMeleeStrikeAggravated?: { acting: boolean; opposing: boolean };
  /** "…that minion's initial strike this round gets FIRST STRIKE"
   *  (Haymaker, Forearm Block's next-round clause) — a round-scoped
   *  grant, reset with the rest of the round's riders. The other two
   *  sources are the strike itself and a static on the minion.
   *  docs/first-strike-design.md §1 */
  firstStrikeRound?: { acting: boolean; opposing: boolean };
  /** A minion that cannot use cards requiring these Disciplines this combat. */
  barredDisciplines?: { minion: MinionId; disciplines: string[] };
  /** "The acting minion cannot dodge during the first round." */
  noDodgeFirstRound?: { acting: boolean; opposing: boolean };
  /** "If ANOTHER ROUND of combat occurs, this minion gets first strike on
   *  their initial strike THAT round" (Forearm Block) — promoted into
   *  `firstStrikeRound` at the round boundary, after that field is
   *  cleared. docs/first-strike-cards-design.md §2 */
  firstStrikeNextRound?: { acting: boolean; opposing: boolean };
  /** "Prevent N damage from the opposing minion's NEXT HAND STRIKE this
   *  round" (Forearm Block) — points held against hand-strike damage
   *  aimed at this side. Spent by the first hand strike they meet, and
   *  whatever is left is LOST rather than carried on: the card does not
   *  say "can prevent" [ANK 20200318].
   *  docs/first-strike-cards-design.md §2 */
  preventHandStrike?: { acting: number; opposing: number };
  /** "This minion's INITIAL STRIKE this round will be strike: hand strike
   *  at +N damage" (Haymaker) — the strike is not a choice this round,
   *  and the number is the bonus. The normal-round twin of
   *  `forcedAdditionalStrike`. docs/first-strike-cards-design.md §3 */
  forcedHandStrike?: { acting: number | null; opposing: number | null };
  /** "If either minion inflicts MORE DAMAGE than the other this round,
   *  that minion gets an optional press this round" (Haymaker) — settled
   *  as the round leaves damage resolution, which is the first moment
   *  both totals are final. docs/first-strike-cards-design.md §3 */
  pressToBiggerHitter?: boolean;
  /** Set while ONE side's first strike is resolving, naming the side
   *  whose ordinary strike has not been resolved yet. The round's second
   *  half is picked up when that damage has finished, which is the only
   *  moment the engine knows whether the second striker is still there.
   *  docs/first-strike-design.md §2 */
  pendingSecondStrike?: "acting" | "opposing" | null;
  /** "All damage inflicted on vampires during the resulting combat is
   *  aggravated" (Dawn Operation). Unlike `handStrikesAggravated` this is
   *  combat-scoped (never reset per round), covers BOTH sides, and applies
   *  to every source of damage rather than only hand strikes. Read in
   *  exactly one place: `pushPendingDamage`. */
  allDamageAggravated?: boolean;
  /** The impulse cycle for the CURRENT pending-damage item's prevention
   *  window. Damage resolution used to ask only the victim's controller,
   *  which made "prevent damage to a minion in combat" unplayable by a
   *  minion not in the combat — and p. 28 says ANY Methuselah's minions
   *  may play those cards. Rebuilt per damage item, victim's controller
   *  first (p. 31). docs/outside-combat-design.md */
  damageCycle?: ImpulseCycle;
  /** `pendingDamage.length` when `damageCycle` was built. Prevention can
   *  REMOVE the item at the head, which silently promotes the next one —
   *  and reusing the old cycle for it would skip that victim's prevention
   *  window entirely. Comparing lengths rebuilds the cycle whenever the
   *  head changes, without needing object identity to survive a reload. */
  damageCycleLen?: number;
  /** "Neither combatant can strike during this round" (One With the Land) —
   *  the round number in which strikes are suppressed, else null. */
  suppressStrikesRound: number | null;
  conquerTheBeast?: { counters: number; mandatoryPress: boolean; owner: string; side: "acting"|"opposing" };
  /** Press credits granted by cards this round, spendable in the press
   *  step to continue — or to cancel a press to continue (p. 32). */
  presses: { acting: number; opposing: number };
  /** "1 optional press each combat" credits (retainer statics): granted at
   *  combat start, persist across rounds until spent. */
  pressesCombat: { acting: number; opposing: number };
  /** "1 optional maneuver during that combat" credits (rush riders):
   *  persist across rounds until spent, usable in the range step. */
  maneuverCredits: { acting: number; opposing: number };
  /** "If another round of combat occurs, this vampire gets 1 optional
   *  maneuver that round" (Telepathic Tracking basic) — owed now, paid at
   *  the round boundary into `maneuverCreditsRound`.
   *  docs/next-round-maneuver-design.md */
  maneuverNextRound?: { acting: number; opposing: number };
  /** Round-scoped maneuver credits promoted from `maneuverNextRound`;
   *  reset every round boundary ("that round"). */
  maneuverCreditsRound?: { acting: number; opposing: number };
  /** "This round, this vampire gets 1 optional maneuver, ONLY usable to
   *  get to close range" (Angel's Gift). Its own counter because
   *  `maneuverCredits` is combat-long and unrestricted: this one is reset
   *  each round beside `handStrikesAggravated` and offered only at long
   *  range. It carries both restrictions because the one card that grants
   *  it carries both (docs/play-from-hand-design.md §8). */
  closeManeuvers: { acting: number; opposing: number };
  /** "Only usable to get to long range" (Repulsion). */
  longManeuvers?: { acting: number; opposing: number };
  /** Unused offers to buy a close-only maneuver this round. */
  paidCloseManeuvers?: { acting: number[]; opposing: number[] };
  /** "…can prevent 1 damage during the FIRST ROUND of the resulting
   *  combat" (Precognition). Spent before `preventCredits`, being the
   *  use-it-or-lose-it pool — the rule `closeManeuvers` follows.
   *  docs/blocker-riders-design.md §3 */
  preventCreditsFirstRound: { acting: number; opposing: number };
  /** "They can burn N blood to unlock after block resolution" (Truth in
   *  Darkness) — an offer to that side while combat runs; 0 means none. */
  unlockForBlood: { acting: number; opposing: number };
  /** "…they can strike: combat ends during the first round" (Night
   *  Terrors) — a strike granted by a rider rather than by a card. */
  grantedCombatEnds: { acting: boolean; opposing: boolean };
  /** Internal Recursion [pre]: set only for the rider-granted combat-ends
   *  strike, never for another card's way of ending combat [RTR 20020501]. */
  unlockCombatEndsIfOpposingAllyOrYounger?: { acting: boolean; opposing: boolean };
  /** SPECIFIED strikes a card has granted, offered in the `chooseStrike`
   *  step and SPENT when taken: "1 additional ranged strike: burn weapon"
   *  (Voracious Vermin), "once each combat, this Ravnos can strike:
   *  dodge" (Treasured Samadji). A free additional strike would be a hand
   *  strike, because nothing else would ever offer these.
   *
   *  `grantedCombatEnds` is deliberately NOT folded in here: it is read
   *  at four sites with two conditions attached, so it stays a boolean
   *  meaning one specific thing (docs/weapon-riders-design.md §1).
   *  Optional, so existing fixtures are untouched. */
  grantedStrikes?: { acting: GrantedStrike[]; opposing: GrantedStrike[] };
  /** No maneuvers for this side during the first round. */
  noManeuverFirstRound?: { acting: boolean; opposing: boolean };
  /** Blood a combatant actually BURNED to mend damage this round — not
   *  the damage INFLICTED, which `damageTakenThisRound` holds. The two
   *  come apart for a vampire who goes to torpor with too little blood,
   *  and for an ally (which burns life, not blood), which is why Taste
   *  of Vitae needs its own tally. docs/last-combat-design.md §2 */
  bloodLostThisRound?: { acting: number; opposing: number };
  /** Blood or life lost to damage over the whole combat, allies included. */
  lostThisCombat?: { acting: number; opposing: number };
  /** Continue-only presses that lapse with the round. */
  pressesContinueRound?: { acting: number; opposing: number };
  /** Unused "burn N blood: press to continue" offers this round. */
  paidContinuePresses?: { acting: number[]; opposing: number[] };
  /** The next round is hand strikes only (Grasp of the Python). */
  handStrikesOnlyNextRound?: boolean;
  /** Blood of the Cobra [QUI] was played: this side must now play a
   *  non-ranged strike requiring Quietus from hand, used as if ranged.
   *  Cleared when that strike is chosen and at the round boundary.
   *  docs/blood-of-the-cobra-design.md */
  strikeAsRanged?: { acting: boolean; opposing: boolean };
  /** Minions immune to aggravated damage this round. */
  aggravatedImmuneRound?: MinionId[];
  /** Fear of the Void Below: every round starts at long range. */
  longRangeCombat?: { enders: { acting: number; opposing: number }; discards: Array<{ seat: SeatId; count: number }> };
  /** "1 optional press, ONLY USABLE TO CONTINUE COMBAT, each combat"
   *  (Righteous Blade) — a third credit pool beside `presses` and
   *  `pressesCombat`, offered only for `press:continue` and SPENT FIRST,
   *  the `closeManeuvers` rule. docs/weapon-riders-design.md §4 */
  pressesContinueOnly?: { acting: number; opposing: number };
  /** Damage each side's minion has had inflicted on it by the opposing
   *  minion this round, prevented or not (Revelation of Wrath). */
  foeDamageRound?: { acting: { total: number; aggravated: number }; opposing: { total: number; aggravated: number } };
  /** Damage applied to each side in rounds already finished. */
  damageEarlier?: { acting: number; opposing: number };
  /** Damage applied to each side in the round that just ended (read by
   *  `strengthFromPrevRoundDamage`). */
  damagePrevRound?: { acting: number; opposing: number };
  /** Once-per-combat "press to continue if damaged this round" uses still
   *  unspent (`pressOnDamagedOncePerCombat`). */
  damagePressLeft?: { acting: number; opposing: number };
  /** Kraken's Kiss: torpor at 4 more damage than `from`. */
  krakens?: { side: "acting" | "opposing"; from: number; steals: boolean }[];
  /** "Play a combat card from an ash heap as if from your hand": open until
   *  one is played or this step ends. */
  ashPlay?: { seat: SeatId; source: SeatId; minion: MinionId; round: number; anyDiscipline?: boolean; removeIfBurned?: boolean };
  /** Cards so played: taken out of the ash heap (or sent home) at the end. */
  ashAfter?: { seat: SeatId; cardId: CardInstanceId; name: string; home?: SeatId }[];
  /** Infernal Pursuit: extra cards per replacement. */
  infernal?: Record<SeatId, number>;
  /** Replacements waiting for Infernal Pursuit's discard choice. */
  infernalHeld?: Record<SeatId, number>;
  /** Shotgun Ritual: first-round Blood Sorcery strikes are open. */
  shotgun?: { acting?: boolean; opposing?: boolean };
  /** Target Retainer: this strike goes at the retainer instead. */
  retainerAim?: { acting?: CardInstanceId; opposing?: CardInstanceId };
  /** Heaven's Gate was declined for these allies. */
  gateDeclined?: MinionId[];
  /** Orgy of Blood: the cost of an ally burned in this combat. */
  fallenAlly?: { side: "acting" | "opposing"; cost: number };
  /** Strike at the True Flesh: the sharpened weapons this round. */
  sharpened?: { weapon: CardInstanceId; damage: number }[];
  /** Baal's Bloody Talons: weapons whose strikes are aggravated (+`bonus`
   *  each strike) THIS ROUND, burned at the end of it. */
  talons?: { weapon: CardInstanceId; bonus: number; round: number }[];
  /** Chave de Braço: cards waiting to be put on the opposing minion when the round ends. */
  roundEndAttach?: Array<{
    cardId: CardInstanceId; name: string; controller: SeatId;
    striker: "acting" | "opposing"; victim: MinionId;
    statics?: PermanentStatics; tags?: string[];
  }>;
  /** Basilisk's Touch [myt]: armed for `round`; `done` once it has fired. */
  /** Bestial Vengeance: the chosen retainer deals `damage` every round. */
  retainerBlows?: { minion: MinionId; retainer: CardInstanceId; damage: number }[];
  /** Bestial Vengeance: retainers that were ready when this round's strikes
   *  began — a retainer the opposing strike burns still delivers its blow
   *  [LSJ 20090616]. Taken before any strike resolves, spent at the round's tail. */
  blowsReady?: CardInstanceId[];
  basilisk?: { minion: MinionId; burnBlood: number; round: number; done: boolean }[];
  /** Blood of Acid: `minion` reflects the strike damage it takes during
   *  `round` back at the opposing minion (`aggravated` at [VIC]). */
  acid?: { minion: MinionId; aggravated: boolean; round: number }[];
  /** Aura Reading: seats whose hands are open to the table for the rest of
   *  this combat. */
  openHandSeats?: SeatId[];
  /** Autonomic Mastery [DOM]: an undodged strike resolved — combat ends once
   *  its damage (none) has been dealt. */
  combatEndsAfterDamage?: boolean;
  /** Trap: counters left; any card played restores them. */
  trap?: { counters: number; full: number };
  /** Save Face: blood owed to a vampire still ready after the combat. */
  readyRewards?: { minion: MinionId; amount: number }[];
  /** Roll: replacements the player may swap for the card itself. */
  selfRedraws?: { seat: SeatId; minion: MinionId; cardId: CardInstanceId; name: string }[];
  /** Gemini's Mirror: this side still flips for each strike against it. */
  coinMirror?: { acting: boolean; opposing: boolean };
  /** Eye of Unforgiving Heaven: strikers who owe their controller pool if
   *  burned during this round's resolution. */
  sunSweeps?: { striker: MinionId; seat: SeatId; round: number; pool: number }[];
  /** Unspent mandatory continue-only presses across this combat. */
  mandatoryContinuePresses?: { acting: number; opposing: number };
  /** Unspent first-round-only mandatory continue presses. Zeroed when the
   *  round ends (Talbot's Chainsaw). Absent in saves made before this. */
  mandatoryFirstRoundPresses?: { acting: number; opposing: number };
  /** The mirror: "1 optional press each combat, ONLY USABLE TO END
   *  COMBAT" (Qetu) — offered only for `press:end` and spent first there,
   *  by the same "most restricted credit first" rule.
   *  docs/mummies-design.md §1 */
  pressesEndOnly?: { acting: number; opposing: number };
  /** "With 1 optional press, only usable to end combat" granted by a card
   *  this round (Cold Aura superior) - cleared at the round boundary. */
  pressesEndOnlyRound?: { acting: number; opposing: number };
  /** "This vampire gets first strike with hand and melee-weapon strikes
   *  this round" (Silence of Death). */
  firstStrikeHandMeleeRound?: { acting: boolean; opposing: boolean };
  /** "The opposing minion's weapons inflict no damage on this vampire this
   *  combat" (Mayaparisatya), keyed on the STRIKING side. */
  weaponDamageNullifiedCombat?: { acting: boolean; opposing: boolean };
  /** Damage dealt during normal strike resolution by cards (not strikes). */
  resolutionDamage?: Array<{ victim: MinionId; amount: number; closeOnly: boolean; round?: number }>;
  /** Swoop: strength that counts only in the round's initial strike. */
  strengthBonusInitial?: { acting: number; opposing: number };
  /** Island of Yiaros: strength for the strike now resolving, only. */
  strengthBonusStrike?: { acting: number; opposing: number };
  /** Dam the Heart's River: extra damage taken by a side's combatant. */
  damageTakenBonus?: { acting: number; opposing: number };
  /** Dam the Heart's River [QUI]: blood or life each strike costs a side. */
  strikeTax?: { acting: number; opposing: number };
  /** Persistent strike surcharge from the opposing bearer's own text. Keyed
   *  by the TAXED side. Card strikes pay through `priceOf`; the others pay
   *  at declaration alongside `strikeTax`. */
  bearerStrikeTax?: {
    acting: NonNullable<PermanentStatics["bearerStrikeTax"]> | null;
    opposing: NonNullable<PermanentStatics["bearerStrikeTax"]> | null;
  };
  /** Sides that cannot cancel frenzy cards this combat (Taming the Beast). */
  noFrenzyCancel?: { acting: boolean; opposing: boolean };
  /** Rockheart [VIS]: halve later strike damage to these sides. */
  preventHalfStrikes?: { acting: boolean; opposing: boolean };
  /** A first strike has silenced this side's pending strike (Pounce). */
  silencedStrike?: { side: "acting" | "opposing"; round: number };
  /** Prevention waiting for a minion's next hand or melee strike damage. */
  parries?: Array<{ minion: MinionId; amount: number; round: number }>;
  /** Additional strikes granted again each round of this combat. */
  additionalEachRound?: { acting: number; opposing: number };
  /** "The opposing minion cannot play grapple cards this combat"
   *  (Immense Size), keyed on the side that is barred. */
  noGrapple?: { acting: boolean; opposing: boolean };
  /** "The opposing minion cannot play any strike cards for the duration of
   *  this combat" (Thoughts Betrayed), keyed on the side that is barred. */
  noStrikeCards?: { acting: boolean; opposing: boolean };
  /** As `noStrikeCards`, but only while the round is 1 (Coordinate Attacks). */
  noStrikeCardsFirstRound?: { acting: boolean; opposing: boolean };
  /** "Strikes that are not hand strikes cannot be used this round (BY
   *  EITHER COMBATANT)" (Immortal Grapple) — a single boolean rather
   *  than the usual per-side pair, because reaching both combatants is
   *  what the card is. Round-scoped; gates OPTIONS.
   *  docs/round-end-design.md §2 */
  handStrikesOnly?: boolean;
  /** "If another round of combat occurs, that round is at close range
   *  (skip the determine range step for that round)" (Immortal Grapple
   *  superior). At the next round boundary the flag remains set through
   *  the pre-range window, then skips only the determine-range step. Also
   *  set during pre-range by effects that establish the current range. */
  skipRangeNextRound?: boolean;
  /** "…set the range in the next round of that combat". */
  nextRoundRange?: "close" | "long";
  /** Every round is at close range with no determine-range step (Storm Sewers). */
  closeEveryRound?: boolean;
  /** The range is close for the whole combat; nothing changes it. */
  rangeLocked?: "close" | "long";
  /**
   * "THE STRIKE DOES +N DAMAGE" (Target Head) — added to the strike's own
   * damage, which is NOT the same question as `aimBonus`.
   *
   * `aimBonus` is "if any damage is successfully inflicted, they take +N
   * FROM THIS STRIKE": it rides an item that already survived prevention.
   * This one is part of what the strike deals, so it is added where the
   * ammo bonus is and prevention eats it like any other damage. Two
   * fields because the cards ask two different questions; conflating them
   * would make Target Head's bonus unpreventable.
   * docs/aim-design.md §3
   */
  aimStrikeBonus?: { acting: number; opposing: number };
  /**
   * The deferred half of an aim card: "IF ANY DAMAGE FROM THIS STRIKE IS
   * SUCCESSFULLY INFLICTED on the opposing minion, …".
   *
   * Keyed by the side that PLAYED the aim; fired at the damage chokepoint
   * the first time that side's strike actually puts damage on the other
   * combatant, and spent when it fires. [RTR 19960221]: an aim "can be
   * played on a strike that does no damage, even a dodge or a combat
   * ends, but has no effect in that case" — which is only true if the
   * payload waits for the damage rather than applying at play time.
   * docs/aim-design.md §2
   */
  aimRiders?: { acting: AimRider[]; opposing: AimRider[] };
  /** "…cannot use any ADDITIONAL STRIKES or presses this round" (Target
   *  Head). Keyed by the BARRED side, round-scoped. [LSJ 20011214-5]: the
   *  minion cannot even play a card that provides an additional strike,
   *  so this gates options as well as grants. */
  noAdditionalStrikes?: { acting: boolean; opposing: boolean };
  /** "…cannot press THIS ROUND" (Target Head, Target Vitals). Separate from
   *  `restrict.press`, which lasts the whole combat. */
  pressBarRound?: { acting: boolean; opposing: boolean };
  /** A strike CARD committed in the determine-range step. Its minion still
   *  gets to play an aim in the strike phase [LSJ 20080409]; cleared once
   *  they aim or pass. */
  rangeStrikeAim?: { acting: boolean; opposing: boolean };
  /**
   * "…may use maneuvers or presses only if they REQUIRE Obfuscate, Blood
   * Sorcery or Flight this action" (Target Leg). The allowed discipline
   * abbreviations, keyed by the restricted side.
   *
   * ACTION-scoped, so unlike almost everything else on the frame it is
   * NOT cleared at the round boundary — and the frame dies with the
   * action, which is what makes that safe.
   */
  moveDisciplines?: { acting: string[] | null; opposing: string[] | null };
  /**
   * "…and you may SET THE RANGE for the next round" (Target Head), earned
   * but not yet asked.
   *
   * The question cannot be asked when the rider fires: damage resolution
   * comes BEFORE the press step, so at that moment nobody knows whether
   * there is a next round to set the range for. It is asked at the round
   * boundary instead, where `willContinue` is settled — and answering it
   * skips that round's determine-range step [RTR 19970630].
   */
  pendingSetRange?: Array<{ seat: SeatId; cardName: string; cardId: CardInstanceId }>;
  /** "A minion can play only one AIM each strike" — a per-KEYWORD limit,
   *  where `combatLimit` counts by card name. Cleared whenever a strike
   *  slot is filled or a new sub-round begins. */
  aimsThisStrike?: MinionId[];
  /** Strike NAMES whose resolution burned a combatant this combat
   *  (Sword of the Archangel's "if the opposing vampire is burned during
   *  this weapon's strike resolution"). Written at the one chokepoint for
   *  damage actually inflicted; the name is enough, since a weapon's
   *  strike carries its card's name. docs/weapon-riders-design.md §6 */
  burnedByStrike?: string[];
  /** Minions burned in this combat and who is credited with it
   *  (docs/burn-a-minion-design.md). */
  burns?: BurnRecord[];
  /** Damage each weapon has inflicted this combat (Wooden Stake). */
  weaponDamage?: Record<string, number>;
  /** The mirror: "the opposing minion CANNOT strike: combat ends during
   *  the first round of that combat" (Hunter's Mark superior). Keyed by
   *  the side that is BARRED; a gate on options, checked beside
   *  `PermanentStatics.opposingCannotCombatEnds`, which says the same
   *  thing from a card in play. docs/rush-outcome-design.md §5 */
  noCombatEndsFirstRound: { acting: boolean; opposing: boolean };
  /** Combat-long "optional maneuver or press": one credit, either use. */
  eitherCredits?: { acting: number; opposing: number };
  /** Weapons that exist only for this combat (Horrid Reality). */
  tempWeapons?: Array<{ cardId: CardInstanceId; shuffleBack: boolean }>;
  /** The side that cannot strike: combat ends for this whole combat. */
  noCombatEnds?: { acting: boolean; opposing: boolean };
  /** Strikes the keyed side "cannot" make THIS ROUND (Sanguine
   *  Entrapment). Cleared at the round boundary. */
  roundStrikeBar?: { acting: Array<"dodge" | "combatEnds">; opposing: Array<"dodge" | "combatEnds"> };
  /** First-round-only credits of vampire abilities; dropped at round 2. */
  firstRoundCredits?: Record<"acting" | "opposing", { maneuver: number; press: number; either: number }>;
  /** "Can prevent N damage during the resulting combat" (Beast Meld) — a
   *  credit spent in the damage-resolution step, unlike a prevention card,
   *  which resolves on the spot. Persists across rounds until spent. */
  preventCredits: { acting: number; opposing: number };
  /**
   * The ROUND-scoped prevention pool — `combatCredits.prevent` (Obedient
   * Flesh, Bear's Skin basic, Unflinching Persistence superior), which its
   * own spec has always been documented as "this round only" while the code
   * put it in the combat-long pool above.
   *
   * One entry per prevention POINT, and each entry carries the disciplines
   * its granting mode required, because "this damage cannot be prevented by
   * cards requiring Fortitude" (Blood Fury, Soul Burn) has to be answerable
   * about a credit. A bare count cannot answer it — which is the deviation
   * `tests/cards/discipline-filtered.test.ts` recorded, and which
   * Unflinching Persistence ([for], grants a credit) is the first card to
   * break. docs/armour-design.md §4
   */
  preventCreditsRound?: { acting: string[][]; opposing: string[][] };
  /** "This combat, this vampire can prevent N damage EACH ROUND" (Bear's
   *  Skin superior, Tranquility Shield) — a RATE, not a pool: granted
   *  once, never reset, and refreshed every round by zeroing
   *  `preventPerRoundUsed`. Neither `preventCredits` (a combat-long pool)
   *  nor `preventCreditsFirstRound` (a round-1 pool) can express it.
   *  docs/round-recurring-combat-design.md §2 */
  preventPerRound: { acting: number; opposing: number };
  /** How much of that rate has been spent this round — reset at the round
   *  boundary beside `handStrikesAggravated`. */
  preventPerRoundUsed: { acting: number; opposing: number };
  /** Discipline provenance for each point of `preventPerRound`, so a damage
   *  packet's `noPreventBy` filter reaches a rate as it already reaches a
   *  credit (Soulgrinder superior vs Tranquility Shield's [for] rate)
   *  [LSJ 20050628]. Absent on legacy/manually seeded frames, whose bare
   *  count stays usable as before. */
  preventPerRoundTags?: {
    acting: Array<{ disciplines: string[]; used: boolean }>;
    opposing: Array<{ disciplines: string[]; used: boolean }>;
  };
  /** "This combat, <X> takes N damage each round" (Carrion Crows, Weather
   *  Control). docs/round-recurring-combat-design.md §3 */
  roundDamage: CombatRoundDamageRider[];
  /** A pre-range damage queue must finish before range can be determined. */
  preRangeDamageResolving?: boolean;
  /** "…and the opposing vampire takes 1 UNPREVENTABLE damage during the
   *  press step each round" (Drawing Out the Beast superior, Necrosis
   *  [THN]). A round damage rider whose WINDOW is the press step, which
   *  `roundDamage.when`'s two values cannot express — that field chooses
   *  between "before range" and "normal strike resolution", and a late
   *  rider has to land after the strikes so it cannot be answered by the
   *  same round's prevention. Keyed by the side that takes it, and only
   *  fired while both combatants are still in the fight.
   *  docs/card-rules-audit.md */
  pressStepDamage?: { acting: number; opposing: number };
  /** Legacy saves may contain this pre-resolution Necrosis flag. New
   *  strikes store their rider on Strike and add it to pressStepDamage
   *  only when the strike resolves at close range without being dodged. */
  pressStepDamageIfCloseStrike?: { acting: boolean; opposing: boolean };
  /** Fires once per round, even if the press step is re-entered. */
  pressStepDamageDone?: boolean;
  /** "During the press step each round, draw N card(s). Discard down to
   *  your hand size afterward" (Improvised Tactics [aus]) — armed once,
   *  paid once per round at the press step. */
  pressStepDraw?: { acting: number; opposing: number };
  pressStepDrawDone?: boolean;
  /** Frenzy (master): "this round has a press, only usable to continue
   *  combat" — it stands before any other press [ANK 20200525-1]. */
  frenzyPressRound?: boolean;
  /** Frenzy (master): "cannot use presses to end combat" this round. */
  frenzyEndBarRound?: { acting: boolean; opposing: boolean };
  /** Frenzy (master): "cannot use equipment" this round. */
  equipmentBarRound?: { acting: boolean; opposing: boolean };
  /** Which side the master Frenzy was used on (Tranquility Shield undoes it). */
  frenzyMasterSide?: "acting" | "opposing";
  /** Battle Frenzy: additional strikes each round that do not use the
   *  limited slot, and the blood burned in each press step. */
  additionalFreeEachRound?: { acting: number; opposing: number };
  pressStepBurn?: { acting: number; opposing: number };
  pressStepBurnDone?: boolean;
  /** Damage resolution was entered from the press step; resume it without
   * opening the additional-strike window again. Serializable for saves. */
  pressDamageResolving?: boolean;
  /** "Strike: … when the opposing minion inflicts damage with a HAND
   *  STRIKE this round (even if the damage is prevented), he or she takes
   *  an equal amount of damage during strike resolution as well" (King of
   *  the Mountain [FOR]). `amount` is stamped at infliction, before
   *  prevention, which is what the parenthetical asks for. */
  reflectHandStrike?: {
    acting: number | null;
    opposing: number | null;
  };
  /** "Prevent ALL damage from the opposing minion's STRIKE" — a round
   *  scoped flag rather than a one-item prevention, because the rider is
   *  printed as a property of the whole strike and a later sub-strike in
   *  the same round must not sneak past it (King of the Mountain [for]).
   *  Set on the DEFENDING side, keyed like `preventAllFrom`. */
  preventOpposingStrikeRound?: { acting: boolean; opposing: boolean };
  /** "[FOR] …each round of this combat, this vampire may BURN N BLOOD to
   *  prevent all damage from the opposing minion's INITIAL strike for that
   *  round" (Superior Mettle). Keyed by the PROTECTED side; the blood cost
   *  is paid per strike, so it survives the round boundary. */
  initialStrikeShield?: { acting: number | null; opposing: number | null };
  /** "…this vampire is IMMUNE TO NON-AGGRAVATED DAMAGE this round" and
   *  "…may prevent N damage from the opposing minion's strikes each
   *  round" (Bloodform [VIC]) — a combat-long prevention RATE that only
   *  applies to non-aggravated damage, which `preventPerRound` has no
   *  filter for. `amount: null` means immunity. */
  nonAggravatedShieldRound?: {
    acting: { amount: number | null; used: number } | null;
    opposing: { amount: number | null; used: number } | null;
  };
  /** "…cannot strike (superior Bloodform) this round" — a printed
   *  restriction on the defender, gated where strikes are OFFERED so it
   *  needs no second check at resolution. Keyed by the barred side. */
  cannotStrikeRound?: { acting: boolean; opposing: boolean };
  /** Weapons a retainer used this round (Ghoul Retainer): neither the
   *  employer nor another retainer may use them until the next round.
   *  docs/ghoul-retainer-design.md */
  retainerWeapons?: { round: number; cards: CardInstanceId[] };
  /** Set while a retainer is asking or using a weapon: restrictions that
   *  bind "the bearer" do not bind it [ANK 20171003]. */
  retainerWielding?: boolean;
  /** The weapon use being resolved right now; set only inside
   *  `resolveStrikes(cf, "retainer")`. */
  retainerStrike?: { side: "acting" | "opposing"; strike: Strike };
  /** "…strikes and damage from retainers have no effect on this vampire"
   *  (Eyes of Blades [AUS][CEL]) — this round, keyed by the protected side. */
  retainerImmuneRound?: { acting: boolean; opposing: boolean };
  /** "…may cancel a maneuver used by the opposing minion, once each round
   *  this combat" (Rigor Mortis [THN]) — a per-round charge, spent at the
   *  one place a maneuver is taken. */
  maneuverCancelCharges?: { acting: number; opposing: number };
  /** "…if any damage is successfully inflicted ON THIS VAMPIRE in a given
   *  round, the opposing minion cannot press / use additional strikes
   *  THAT ROUND" (Sympathetic Agony). Armed for a round and fired at
   *  infliction, the same shape `pressIfDamaged` uses — `minion` is the
   *  SHIELDED side, so the bar lands on its opponent. */
  pressBarIfDamaged?: Array<{
    minion: MinionId;
    round: number;
    additionalStrikes: boolean;
  }>;
  /** "If the range is close, this vampire burns N blood to put this card on
   *  the opposing minion and LOCK THEM" — the payload of a "strike: combat
   *  ends" that is conditional on the range at resolution (Serpent's
   *  Numbing Kiss [PRE][SER]). */
  combatEndsFollowups?: Array<{ from: "acting" | "opposing"; chosen: MinionId }>;
  combatEndsAttachment?: {
    from: "acting" | "opposing";
    cardName: string;
    bloodCost: number;
    statics: PermanentStatics;
    tags: string[];
    lockVictim: boolean;
    burnInVictimUnlock: boolean;
    cardId?: CardInstanceId;
  } | null;
  /** One-shot environmental damage selected during the initial strike
   *  resolution phase (Call the Wild Hunt superior). */
  initialStrikeDamage?: Array<{ cardId: CardInstanceId; minion: MinionId; amount: number }>;
  initialStrikeDamageUsed?: CardInstanceId[];
  /** "If a damage is successfully inflicted on this vampire in a given
   *  round, any ADDITIONAL damage inflicted on them in the same round is
   *  automatically prevented" (Flesh of Marble) — "nonAgg" at [pro],
   *  where aggravated damage is exempt, "all" at [PRO], which prints the
   *  exception away. docs/round-recurring-combat-design.md §5 */
  autoPreventAfterFirst: {
    acting: "nonAgg" | "all" | null;
    opposing: "nonAgg" | "all" | null;
  };
  /** Damage points actually APPLIED to each combatant this round — the
   *  input `autoPreventAfterFirst` reads ("successfully inflicted", not
   *  merely queued). Reset at the round boundary. */
  damageTakenThisRound: { acting: number; opposing: number };
  /** The environmental subset of `damageTakenThisRound` (`source: null`).
   *  Cards asking what a combatant itself inflicted subtract this on both
   *  sides; optional for combat frames saved before wave 233. */
  environmentalDamageTakenThisRound?: { acting: number; opposing: number };
  /** "This combat, frenzy cards cannot be used on this vampire"
   *  (Tranquility Shield) — a gate on OPTIONS: a frenzy mode is not
   *  offered when the combatant it would be used on is immune.
   *  docs/round-recurring-combat-design.md §6 */
  frenzyImmune: { acting: boolean; opposing: boolean };
  /** The flags in `restrict[side]` were set by a FRENZY card. Provenance,
   *  not an undo log: "cancel the effects of frenzy cards already used on
   *  this vampire" removes exactly what a frenzy card put there, and this
   *  plus `PlayCostMod.fromFrenzy` is everything a frenzy card in the V5
   *  pool can aim at the other combatant. */
  frenzyRestrict: { acting: boolean; opposing: boolean };
  /** Non-frenzy restrictions, kept separately so canceling frenzy cannot
   * remove an overlapping restriction. Optional for older saved combats. */
  nonFrenzyRestrict?: {
    acting: { maneuver: boolean; press: boolean; equipment: boolean };
    opposing: { maneuver: boolean; press: boolean; equipment: boolean };
  };
  /** Card instances whose "each round of combat" ability was used this
   *  round (War Ghoul's prevention) — cleared when a new round begins. */
  usedThisRound: CardInstanceId[];
  /** Prevention purchased for this round against damage from a subtype. */
  preventFromTagRound?: Array<{ minion: MinionId; tag: string; round: number }>;
  /** The same, scoped to the whole COMBAT rather than the round
   *  ("can prevent 1 damage each combat", Guardian Angel) — never reset
   *  while the frame lives. docs/conditional-statics-design.md §4 */
  usedThisCombat: CardInstanceId[];
  /** The part of `maneuverCredits` that comes from EQUIPMENT (Drum of Xipe
   *  Totec). Not spendable while the side is barred from using equipment
   *  (Drawing Out the Beast) [RTR 20010710]. */
  equipmentManeuvers?: { acting: number; opposing: number };
  /** Gun-strike prevention points a card still holds this combat (Kevlar
   *  Vest: "can prevent 2 damage from gun strikes", spread over separate
   *  strikes [LSJ 20081210]; unused points carry over because it says
   *  "can" [ANK 20200318]). Present only while points remain; the card is
   *  then NOT in `usedThisCombat`. docs/damage-prevention-pool-design.md */
  gunPreventionLeft?: Record<CardInstanceId, number>;
  /** Combat-card names played this round / this combat, for the
   *  "only one X each round/combat" limits (p. 32). */
  playedThisRound: string[];
  playedThisCombat: string[];
  /** Free Fight: the locked Brothers who may take each other's place.
   *  docs/free-fight-design.md */
  tagTeams?: Array<{
    cardId: CardInstanceId;
    cardName: string;
    seat: SeatId;
    members: MinionId[];
    /** [SAN]: members still owed their optional press. */
    press: MinionId[];
    /** The round whose once-each-round swap has been used. */
    swappedRound?: number;
  }>;
  /** What stays with a combatant who was swapped out, by minion. */
  tagStash?: Record<MinionId, Record<string, unknown>>;
  /** Every combat card played in this combat, with WHO played it and in
   *  WHICH ROUND — the only record that survives the round reset, and so
   *  the only one able to answer "not usable if this minion played a
   *  Haymaker LAST round". docs/first-strike-cards-design.md §3 */
  playedHistory?: Array<{
    name: string;
    minion: MinionId;
    round: number;
    /** Identity/controller retained for delayed effects after the card leaves hand. */
    cardId?: CardInstanceId;
    seat?: SeatId;
    strikePhase?: number;
    mode?: DisciplineLevel | null;
    /** The mode's variant, where two modes share a level (Blissful Agony
     *  [ani] and [val] are both basic). */
    variant?: string;
    // Additional strike granted by this mode, if any — used after the first
    // strike pair resolves (V5 p. 32), not during strike resolution.
    addlCount?: number;
    addlLimited?: boolean;
  }>;
  /** Using a weapon's maneuver commits that weapon's strike for the
   *  round (.44 ruling, p. 47); one weapon maneuver per combat. */
  committedStrike: { acting: CardInstanceId | null; opposing: CardInstanceId | null };
  usedWeaponManeuver: { acting: CardInstanceId | null; opposing: CardInstanceId | null };
  /** How many maneuvers each WEAPON has spent this combat. The side slot
   *  above still holds "one weapon per side", but a weapon printed with
   *  two maneuvers needs its own count, keyed by card instance for the
   *  Chainsaw reason: two copies are two weapons.
   *  docs/conditional-weapons-design.md §1 */
  weaponManeuversUsed?: Record<CardInstanceId, number>;
  /** "This combat, the opposing minion cannot maneuver / press / use
   *  equipment" (Terror Frenzy) — per-side combat restrictions. */
  restrict: {
    acting: { maneuver: boolean; press: boolean; equipment: boolean };
    opposing: { maneuver: boolean; press: boolean; equipment: boolean };
  };
  /** Directional movement bans imposed by Frenzy cards, combat-long. */
  frenzyDirection?: {
    acting: { close?: boolean; long?: boolean; continue?: boolean; end?: boolean };
    opposing: { close?: boolean; long?: boolean; continue?: boolean; end?: boolean };
  };
  /** Unpreventable press-step damage which lasts for the entire combat. */
  pressStepDamageCombat?: { acting: number; opposing: number };
  frenzyStrengthBonus?: { acting: number; opposing: number };
  frenzyPressDamage?: { acting: number; opposing: number };
  /** "The opposing vampire's strikes with weapons inflict no damage this
   *  round" (Blood Fury, Blood Rage, Soul Burn) — keyed by the STRIKING
   *  side, reset each round beside `handStrikesAggravated`. Only true
   *  weapon strikes (`Strike.source === "weapon"`) are affected; a
   *  card-granted fixed-damage strike is not a weapon.
   *  docs/discipline-filtered-design.md §4 */
  weaponDamageNullified: { acting: boolean; opposing: boolean };
  /**
   * Ammo loaded into a gun, by the gun's card id.
   *
   * THE COMBAT FRAME IS THE RIGHT SCOPE, and it is the whole reason this
   * needs no cleanup: every ammo card says "for the remainder of this
   * combat" and "no more than one ammo card can be used on a gun each
   * combat", so the record and both rules die with the frame. A flag that
   * must be cleared when combat ends is one that will one day survive a
   * combat ending — and combat ends four different ways.
   *
   * Keyed by CARD, not by minion or by side: the gun keeps its ammo if it
   * changes hands mid-combat, and one minion carrying two guns loads them
   * separately. docs/ammo-design.md §3
   */
  ammo: Record<CardInstanceId, AmmoLoad>;
  /**
   * How many times each gun has been STRUCK WITH this combat, by card id.
   *
   * Counted at declaration, which is what Glaser Rounds needs: "not
   * usable the first time the gun is used in a given combat", and
   * [RTR 19941109] — "must wait until the second time a given gun is used
   * in a given combat to play it". The ammo window opens after the strike
   * is declared, so at that moment this already counts the strike being
   * asked about: the first use reads 1, and Glaser wants 2 or more.
   */
  gunUses: Record<CardInstanceId, number>;
  /** "Strike cards cost the acting minion +1 blood or life during the
   *  resulting combat" (Ensnare a Beast superior) — play-cost modifiers
   *  scoped to this combat. docs/play-cost-design.md §2 */
  playCostMods: PlayCostMod[];
  /** "After combat ends, <do X>" (Catatonic Fear, Pass Through Shadow,
   *  Form of Mist) — riders applied once the frame has POPPED, where
   *  `notifyCombatEnded` runs. docs/after-combat-ends-design.md §2 */
  afterCombatEnds: AfterCombatRider[];
  /**
   * Seats whose card replacement waits **"until after combat"** (Dodge,
   * Fake Out, Boxed In).
   *
   * NOT the same as the action's `drawAfter`, and the difference is real:
   * combat ends before the action it happened inside resolves — a blocked
   * action still has its resolution ahead of it — so a combat card
   * deferred to "after the action" would come back one step too late, and
   * a reaction played in that window would see a hand short of a card.
   * docs/basic-combat-design.md §2
   */
  drawAfterCombat?: SeatId[];
  /** "…inflict N unpreventable environmental damage on the acting vampire
   *  AFTER THE COMBAT ENDS" (FBI Special Affairs Division). Queued on the
   *  frame and drained at the engine's one `CombatEnded` site — the
   *  `drawAfterCombat` treatment, for the same reason: a combat ends four
   *  different ways. docs/counter-clock-events-design.md §3 */
  damageAfterCombat?: Array<{ minion: MinionId; amount: number }>;
  /** "Prevent all damage from the opposing minion's strikes THIS ROUND"
   *  (Rolling with the Punches superior) — per side, reset each round,
   *  checked at the `pushPendingDamage` chokepoint (§4). */
  preventAllFrom: { acting: boolean; opposing: boolean };
  /** Discipline requirements for each round-long prevention shield. */
  preventAllFromDisciplines?: { acting: string[][]; opposing: string[][] };
  /** "…the opposing minion CANNOT USE CARDS REQUIRING Protean [pro] or
   *  Vicissitude [vic] until the end of combat" (Powder of Rigidity). On
   *  the frame because it dies with the combat; read by the two option
   *  gatherers, which is every way a card is used.
   *  docs/equip-unlocks-design.md §4 */
  disciplineBans?: Array<{ minion: MinionId; disciplines: string[] }>;
  /** Damage awaiting prevention + mend, acting minion's first (p. 29). */
  pendingDamage: PendingDamage[];
  /** A combatant borrowed while strikes or damage are still to resolve.
   *  Damage finishes before control moves and combat ends [LSJ 20020618]. */
  pendingBorrows?: Array<{
    minion: MinionId;
    to: SeatId;
    until: "endOfTurn" | "borrowerUnlock" | "endOfNextAction";
    mustBleedOnLoan?: boolean;
  }>;
  willContinue: boolean;
  /** The most recent press played this round ended the combat (a cancel of a standing continue). Psyche! superior is offered then, while the other side still answers. */
  endPressPlayed?: boolean;
  endedPrematurely: boolean;
  cycle: ImpulseCycle;
}

/** Votes a card handed a seat during polling, split by the direction the
 *  card printed. `any` is the ordinary case — "this vampire gets +2 votes"
 *  says nothing about which way, so the seat aims them. */
export interface VoteGrants {
  any: number;
  for: number;
  against: number;
}

/** A successful political action's referendum (p. 27–28, politics
 *  design): terms chosen by the caller only now (the one exception to
 *  details-at-announcement, p. 25), then polling on an impulse cycle
 *  (casting is an effect and rewinds; quiescence closes polling), then
 *  tally — more for than against passes, ties fail. */
/** What a passed referendum does once its effect has been applied in full.
 *  docs/referendum-outcomes-design.md §4.1 */
export type ReferendumAfterEffect =
  /** "If the referendum passes, the controller of the vampire calling the
   *  referendum burns N pool" (Treachery) — "after the referendum effects
   *  are applied, including any oust and pool gained from it"
   *  [LSJ 20090115-2]. */
  | { kind: "burnCallerPool"; amount: number }
  /** Deadly Secrets: the card's player draws after the effects, on a pass. */
  | { kind: "drawCards"; seat: SeatId; count: number }
  /** "If … the effect of the referendum causes you to lose pool, the
   *  controller of the acting vampire loses the same amount" (Poison Pill).
   *  `seat` is the "you". */
  | { kind: "mirrorPoolLoss"; seat: SeatId }
  /** "If this referendum passes, put this card on the acting vampire and
   *  put a counter on this card" (Aura of Invincibility) — out of `seat`'s
   *  ash heap, and only if it is still there and the vampire still in play
   *  [ANK 20220805]. */
  | {
      kind: "attachFromAshHeap";
      seat: SeatId;
      cardId: CardInstanceId;
      name: string;
      minion: MinionId;
      statics: PermanentStatics;
      counters: number;
    };

export interface ReferendumFrame {
  /** Cards that sold votes once in this referendum (Lyndhurst Estate). */
  voteSalesUsed?: CardInstanceId[];
  kind: "referendum";
  actionId: ActionId;
  caller: SeatId;
  /** Handler key of the political action card that called this; empty
   *  for a blood-hunt referendum (not a card, p. 35). */
  cardName: string;
  /** Instance id of the calling card, kept so a title-granting referendum
   *  can attach it on a pass (or burn it on a fail). Null for blood hunts. */
  cardInstanceId?: CardInstanceId | null;
  /** Whose card the calling card is, when that is not the caller: a
   *  political action card played from The Erciyes Fragments belongs to
   *  the Methuselah whose ash heap it came out of, and a retrieval
   *  (Delaying Tactics) puts it back in THAT hand [LSJ 20050324]. */
  cardOwner?: SeatId;
  /** The calling card was played off a store that removes it from the game
   *  when burned (The Erciyes Fragments) — its fail burn at the end of a
   *  held referendum removes it instead of filing it by the caller. */
  removeCardFromGame?: boolean;
  /** Unlocks owed once this referendum is over (Warsaw Station). */
  unlockAfter?: Array<{ minion: MinionId; clan: string }>;
  /** Optional handler wrapper (Charming Lobby) distinct from the political
   *  action card whose terms and card identity the referendum uses. */
  handlerName?: string;
  handlerMode?: DisciplineLevel | null;
  /** "political": a political action's referendum (terms, calling-card
   *  vote). "bloodHunt": automatic after diablerie — no terms, no
   *  calling card, and on a pass the diablerist is burned. */
  variant: "political" | "bloodHunt";
  /** The diablerist, burned if a blood-hunt referendum passes. */
  bloodHuntTarget: MinionId | null;
  /** "Cancel that blood hunt" (Absolution of the Diabolist) — set in the
   *  after-resolution impulse of a PASSED blood hunt, which is the one moment
   *  the vampire is "about to be burned". The referendum still passed; only
   *  the burn is called off. docs/blood-hunt-answers-design.md §2 */
  bloodHuntCanceled?: boolean;
  /** Extra votes this ONE referendum grants, by minion or by sect (Cloak of
   *  Blood, Stealing Years) — copied off the diablerist as the hunt is
   *  pushed, so the clause cannot leak into a later referendum.
   *  docs/torpor-prey-design.md §4 */
  extraVotes?: Array<{
    minion?: MinionId;
    sect?: Sect;
    /** "In this referendum, each <clan> / each cardinal gets +1 vote"
     *  (the Justicars, Praxis Seizure, Investiture) — read as votes are
     *  counted, so a vampire leaving the ready region loses it.
     *  docs/vampire-votes-design.md §4.2 */
    clan?: string;
    title?: VampireTitle;
    amount: number;
  }>;
  /** This referendum was called by a card ALREADY IN PLAY granting a
   *  political action ("vampires can call a referendum to burn this
   *  card"), not by a political action card from hand. Carried so one
   *  handler can tell its own two referendums apart (War of Ages).
   *  docs/pool-drain-design.md §6 */
  fromCardInPlay?: boolean;
  /** Votes for the referendum that nobody casts (National Guard Support). */
  fixedVotesFor?: number;
  /** The announcement params of the political action card. */
  cardParams?: Record<string, string>;
  /** "This acting vampire cannot gain blood this action". */
  noBloodGainFor?: MinionId;
  /** "No action modifiers can be played during or after this referendum". */
  noModifiers?: boolean;
  /** The vampire that called this political action — the "acting minion"
   *  for the polling-step action-modifier/reaction split (p. 28). Null
   *  for blood-hunt referendums (no calling minion). */
  callingMinion: MinionId | null;
  /** Votes a card gives a METHUSELAH ("you get +3 votes", Ventrue
   *  Headquarters), keyed by the granting card's instance id: each card is
   *  its own source (p. 28, "or other source"). Bucketed by the DIRECTION
   *  the card printed, each bucket spent on its own.
   *  docs/vampire-votes-design.md §4.1 */
  voteGrants: Record<CardInstanceId, VoteGrants & { seat: SeatId; name: string }>;
  /** Votes a card gives a VAMPIRE ("this vampire gets +2 votes", Bewitching
   *  Oration; "+3 votes against", Protected District). They are that
   *  vampire's votes [p. 47], counted into its group, so every bar on the
   *  vampire bars them too. docs/vampire-votes-design.md §4.3 */
  minionVoteGrants?: Record<MinionId, VoteGrants>;
  /** "When a vampire votes in this referendum, lock him or her" (Disarming
   *  Presence); `exceptSeat`'s vampires are spared ("do not lock your
   *  vampires"). Locking is a side effect, never a bar [RTR 19941109]. */
  lockOnVote?: { exceptSeat?: SeatId };
  /** "Any Camarilla vampire older than that anarch can lock to cancel that
   *  anarch's votes and ballots" (Emissary): an open offer to every seat. */
  cancelVoteOffers?: Array<{ target: MinionId; sect: Sect; olderOnly: boolean }>;
  /** "Non-<sect> vampires cannot cast votes or ballots this referendum"
   *  (Closed Session, Private Audience, Cardinal Benediction) — restricts
   *  the per-vampire title vote sources to this sect. */
  voteRestriction?: { sect: Sect };
  /** "CAMARILLA vampires cannot cast votes or ballots during this referendum"
   *  (Investiture) — the inverse of `voteRestriction`: one sect is barred and
   *  everyone else votes. Two fields rather than a sign on one, because
   *  "only X may vote" and "X may not" are different tables.
   *  docs/in-this-referendum-design.md §2 */
  voteBan?: { sect: Sect };
  /** "Any votes or ballots any magaji cast IN FAVOR of this referendum are
   *  ignored" (Overseer): they are cast, and count for nothing. */
  ignoreForTitle?: VampireTitle;
  /** "…and burning the Edge is worth 1 ADDITIONAL vote" (Eat the Rich) —
   *  added to the Edge's own 1 where the Edge's vote is offered.
   *  docs/in-this-referendum-design.md §2 */
  edgeVoteBonus?: number;
  /** Vampires barred by the calling vampire's own ability. */
  callerBans?: { clans: string[]; exceptSeat?: SeatId };
  /** "Force a vampire to abstain (this cancels their votes and ballots)"
   *  (Scalpel Tongue, Telepathic Vote Counting). Distinct from
   *  `usedSources`, which means "already spent" — a vampire who never
   *  voted has nothing spent but may still be made to abstain.
   *  docs/abstain-gate-design.md */
  abstaining?: MinionId[];
  /** "Change the votes and ballots of the chosen vampire to votes and
   *  ballots of your choice" (Distant Friend, Kindred Coercion superior):
   *  the direction a card FIXED for this vampire's whole group, read by the
   *  group before its first cast [RTR 19991001].
   *  docs/vote-changing-design.md §2 */
  votesChangedTo?: Record<MinionId, boolean>;
  /** The same modifier or reaction once per action per minion (p. 13,
   *  p. 24). The ACTION frame's `played` has popped by the time its
   *  referendum polls, so it is copied here at push and this one is
   *  written during polling. docs/vote-changing-design.md §3.2 */
  played?: Array<{ minion: MinionId; card: string }>;
  /** "Vampires who do not follow the Path of \<x\> get −1 vote" (Absolute
   *  Tyranny superior) — a per-vampire vote modifier scoped to THIS
   *  referendum, where every other vote modifier is either a bonus to the
   *  player (`modifyVotes`) or a permanent aura from a card in play (New
   *  Carthage). Applied where votes are counted and clamped at zero the
   *  same way. Reaches only votes NOT YET CAST: a source spends its votes
   *  once, at a count read when it casts.
   *  docs/path-cards-design.md §§4–5 */
  voteModifiers?: Array<{
    amount: number;
    exceptPath?: string;
    /** "During that referendum, NON-ANARCH TITLES are worth -1 vote"
     *  (Fee Stake) — two conditions on the vampire, not on the path:
     *  they must hold a title at all, and their sect must not be this
     *  one. docs/fee-stake-design.md §3 */
    titledOnly?: boolean;
    notSect?: Sect;
    clan?: string;
    sect?: Sect;
  }>;
  /** Unexpected Coalition: bonus votes that are struck if the clan splits. */
  coalitions?: Array<{ leader: MinionId; clan: string; amount: number; since: number }>;
  /** Hall of Hades' Court multiplier: this vampire's cast votes count twice
   *  at the tally. Set once per referendum (one multiplier per vampire). */
  doubledVotes?: MinionId;
  /** Velvet Tongue [SER]. */
  banCorrupted?: boolean;
  /** "…once results are tallied" (Scorn of Adonis) — effects that outlive
   *  the tally, applied after ReferendumResolved whatever the outcome. */
  postTally?: Array<
    | { kind: "burnPoolVotedAgainst"; amount: number }
    /** "If the referendum FAILS, the Methuselah calling the referendum
     *  burns 1 pool plus 1 additional pool for each vote difference"
     *  (Elder Kindred Network) — the first rider that cares which way the
     *  result went, and the first that reads `margin`. */
    | { kind: "burnCallerOnFail"; base: number; perMargin: number }
    | { kind: "stealOnFail"; from: MinionId; to: MinionId; amount: number }
    /** "Any OTHER Methuselah who casts one or more votes or ballots in
     *  favor of and does not cast votes or ballots against the
     *  referendum gains 1 pool" (Bribes). `seat` is the player, who is
     *  the "other" this is measured against. */
    | { kind: "payVotedForOnly"; amount: number; seat: SeatId }
    /** "If the referendum PASSES, the next referendum a vampire you
     *  control calls passes automatically" (Malkavian Rider Clause). */
    | { kind: "autoPassNextOnPass"; seat: SeatId; thisTurnOnly?: boolean }
    /** "…lock that vampire at the end of the action if the referendum
     *  passes" (Under the Skin superior). */
    | { kind: "lockOnPass"; minion: MinionId }
    /** "…any other Methuselahs who cast votes or ballots in favor of the
     *  referendum burn N pool when the votes are tallied" (Treachery
     *  superior) — only on a pass (owner ruling 2026-10-24), once per SEAT,
     *  and "other" than the caller's. docs/referendum-outcomes-design.md */
    | { kind: "burnVotedForOnPass"; amount: number }
    | { kind: "bloodByAgreement"; minion: MinionId }
  >;
  /** "…AFTER the referendum effects are applied" — riders that wait for the
   *  WHOLE effect, every choice it raises included, not merely the tally
   *  (Treachery, Poison Pill, Aura of Invincibility). Copied into
   *  `GameState.referendumAftermath` when a pass opens it, and run when it
   *  closes. docs/referendum-outcomes-design.md §4 */
  afterEffects?: ReferendumAfterEffect[];
  /** Vox Domini: polling is over NOW. The votes already cast stay in the
   *  record, no more are asked for, and settle tallies at once — unlike
   *  Yoruba Shrine's `forcedFail` alone, which lets polling finish
   *  (owner ruling 2026-10-24). */
  pollingEnded?: boolean;
  /** Yoruba Shrine: the referendum resolves normally but as a FAILURE.
   *  Not the same as cancelling it (§3 of the design doc). */
  forcedFail?: boolean;
  /** Día de los Muertos: this referendum "passes automatically (skip the
   *  polling step)". Terms are still chosen — the card names only the
   *  polling step, and terms are what the referendum DOES — and the tally
   *  is then written directly with a margin of 0: no votes were cast.
   *  docs/politics-locations-design.md §4 */
  autoPass?: boolean;
  /** Telepathic Vote Counting: the referendum never resolves at all — no
   *  result, no effects, and the calling card is returned rather than
   *  burned. Dropped by settle instead of being tallied. */
  cancelled?: boolean;
  /** "terms" and "polling" are the two steps of p. 27–28.
   *  "afterResolution" is the pre-effect impulse for answers to the tally;
   *  "afterEffects" is the post-resolution payout impulse required by RTR
   *  19951110 (docs/referendum-margin-design.md §7). */
  step: "terms" | "polling" | "afterResolution" | "afterEffects";
  /** The tally, recorded when it is taken so the after-resolution window
   *  can read it and the second pass does not recompute it. `margin` is
   *  votesFor − votesAgainst — "each vote by which the referendum
   *  passed", which nothing had ever needed. */
  votesFor?: number;
  votesAgainst?: number;
  margin?: number;
  passed?: boolean;
  /**
   * Which way this referendum moves POOL, copied from the calling card's
   * handler when the frame is pushed.
   *
   * It is on the FRAME rather than looked up from `cardName` on each read
   * because the frame is what `viewFor` projects, and a projection that
   * had to consult the handler registry would be a second place that
   * knows how a referendum is priced. Absent for a blood hunt (no card)
   * and for a bespoke handler that declares nothing — both of which mean
   * "unknown", never "other". docs/ai-referendum-view-design.md §5
   */
  effectKind?: "burn" | "gain" | "other";
  /** Which terms key names the seats that lose pool and which those that
   *  gain it, copied from the calling card's handler with `effectKind`.
   *  Absent where the terms name no seats. */
  seatMap?: {
    losers?: { key: string; each?: number };
    gainers?: { key: string; each?: number };
  };
  /** The caller's choices (allocations, chosen seats/minions). */
  terms: Record<string, string>;
  /**
   * THE TERMS IN WORDS — the label of the option the caller actually
   * chose, kept so the table can say what was called for.
   *
   * Terms are announced publicly (p. 27) and everyone votes on them, but
   * `terms` is a params bag: "alloc" → "Bob=3,Carol=1" tells a player
   * nothing about which way the pool moves, and a generic parse of it
   * gets the SIGN backwards between cards — the same key names the seats
   * that lose on Kine Resources Contested and the ones that gain on
   * Parity Shift (docs/ai-referendum-view-design.md §5.1). The engine
   * already wrote a sentence for this choice when it offered it, so the
   * sentence is kept rather than reconstructed: one question, one place.
   *
   * Absent until the terms step is answered, and for a blood hunt, which
   * has no terms at all (p. 35).
   */
  termsLabel?: string;
  /** Every cast, in order. `minion` is the vampire whose votes they were
   *  (the option's `minion`): a vampire's first entry fixes which way the
   *  rest of its votes may go (p. 28). docs/vampire-votes-design.md §4.5 */
  votes: Array<{
    seat: SeatId;
    source: string;
    count: number;
    inFavor: boolean;
    minion?: MinionId;
    /** How many of `count` a card provided "against" (G00159). */
    provided?: number;
  }>;
  /** Spent vote sources: minion ids, "edge", "caller", "cardvote:<seat>". */
  usedSources: string[];
  /** "Each vampire with a capacity above N can BURN BLOOD TO GAIN VOTES"
   *  (Mob Rule, Rant!) — an open offer to every Methuselah's qualifying
   *  vampires, repeatable unless `maxBloodPerMinion` caps it. Each
   *  purchase casts immediately, because the engine has no "held" votes:
   *  a source spends its votes once, at a count read when it casts.
   *  docs/referendum-blood-design.md §1 */
  bloodVoteOffers?: Array<{
    minCapacity?: number;
    sect?: Sect;
    votesPerBlood: number;
    /** "A vampire with a capacity above M gains an ADDITIONAL vote for
     *  each blood" (Mob Rule) — the second tier. */
    bigCapacity?: number;
    bigVotesPerBlood?: number;
    maxBloodPerMinion?: number;
  }>;
  /** Blood already spent on `bloodVoteOffers` by each vampire, for the
   *  capped form. */
  bloodVotesBought?: Record<MinionId, number>;
  /** "Any vampire casting votes or ballots AGAINST this referendum burns
   *  N blood WHEN THE RESULTS ARE TALLIED" (Cheval de Bataille). NOT the
   *  same as Alexander Silverson's per-cast toll: it reaches votes cast
   *  BEFORE the card was played [RTR 19951110], so it can only be a sweep
   *  at the tally. docs/referendum-blood-design.md §2 */
  againstBloodTaxAtTally?: number;
  cycle: ImpulseCycle;
}

/**
 * One or more Methuselahs have no pool and are about to be ousted (p. 37) —
 * "only usable when you are BEING ousted" / "give pool to a Methuselah with
 * no pool to keep them in the game" (Life Boon). The window between running
 * out of pool and leaving the game.
 *
 * RECORDED DEVIATION, the `combat.damageResolution` one: the frame is
 * pushed only when some seat can play into it, and its cycle carries only
 * those seats, so an ordinary oust asks nobody anything.
 * docs/victory-points-design.md §1
 */
export interface OustFrame {
  kind: "oust";
  cycle: ImpulseCycle;
}

/**
 * One or more vampires are going to torpor and a Minor Boon could stop it —
 * "Is played after the combat ends, keeping the vampire out of torpor"
 * [RTR 19950509-2]. Which vampires is DERIVED from
 * `MinionState.torporPending`; closing the window sends the ones nobody
 * saved. Pushed by `settle` once no combat is underway, and only when some
 * seat can play into it — the OustFrame deviation.
 * docs/boons-design.md §4
 */
export interface TorporFrame {
  kind: "torpor";
  cycle: ImpulseCycle;
}

/** After a leave-torpor action is blocked by a vampire (p. 24), that
 *  blocker's controller may diablerise the acting torpor vampire or
 *  decline; either way the leave-torpor action then fails. */
export interface DiablerieOfferFrame {
  kind: "diablerieOffer";
  /** The blocking vampire, who may commit the diablerie. */
  diablerist: MinionId;
  /** The acting (torpor) vampire being offered up. */
  victim: MinionId;
  /** The blocker's controller — the seat that decides. */
  offerSeat: SeatId;
}

/** A leave-torpor action blocked by a vampire (p. 24): before the
 *  blocker's diablerie offer, the acting seat may play a card usable "when
 *  an action is blocked" even though no combat occurs (Blood Brother
 *  Ambush, ruling 7162 [RTR 20010711]). Pass opens the diablerie offer;
 *  a played Ambush queues its own combat and the offer never appears. */
export interface TorporBlockWindowFrame {
  kind: "torporBlockWindow";
  /** The acting (torpid) vampire's controller — the seat that decides. */
  seat: SeatId;
  blocker: MinionId;
  blockerSeat: SeatId;
  victim: MinionId;
}

/** A blocked equip-a-weapon-from-hand action: before the block takes
 *  effect, the acting seat may play Gift of Bellona [VAL]. */
export interface EquipBlockWindowFrame {
  kind: "equipBlockWindow";
  seat: SeatId;
  /** Passed, or the card resolved: the block now carries on. */
  done: boolean;
  attempt: BlockAttemptFrame;
}

/** "Only usable when this vampire is being diablerized" (Crimson Fury,
 *  [ani]/[ANI]) — a reactive window opened BEFORE the diablerie commits,
 *  addressed to the victim's controller. The card costs 1 blood and is
 *  usable by a locked vampire and by a vampire in torpor, so the usual
 *  ready/unlocked checks are bypassed. The two levels are:
 *  [ani] the diablerie is canceled and the diablerist burns 1 blood;
 *  [ANI] burn both the diablerist and the victim (still considered
 *  successful, so DiablerieCommitted is still emitted). */
export interface DiablerieInterruptFrame {
  kind: "diablerieInterrupt";
  /** The vampire that would commit the diablerie. */
  diablerist: MinionId;
  /** The victim that would be diablerized. */
  victim: MinionId;
  /** The victim's controller — the seat that decides in this window. */
  offerSeat: SeatId;
  /** Impulse cycle over the offerSeat if they have playable cards, else
   *  empty so the frame closes immediately. */
  cycle: ImpulseCycle;
  /** Set by the [ani] level: the diablerie is canceled and the
   *  diablerist will burn this much blood after the window closes. */
  cancelBurn?: number;
  /** Set by the [ANI] level: burn both vampires, but the diablerie is
   *  still considered successful (so the normal DiablerieCommitted event
   *  and blood hunt still happen, with the diablerist burned in addition). */
  burnBoth?: boolean;
  /** True only for a successful diablerise ACTION, not for a diablerie
   *  offered after a blocked leave-torpor action or queued by another card. */
  fromSuccessfulAction?: boolean;
}

/** A successful diablerise action has completed, but its blood hunt has not
 *  yet been called. Rebirth is played in this window. The frame survives in
 *  the saved stack, so passing or playing the card resumes the same referendum
 *  decision rather than committing the diablerie again. */
export interface DiablerieSuccessFrame {
  kind: "diablerieSuccess";
  diablerist: MinionId;
  victim: MinionId;
  offerSeat: SeatId;
  cycle: ImpulseCycle;
  /** Another card already prevents the referendum (for example Fueled by
   *  Heart's Blood). Preserved across the Rebirth window. */
  bloodHuntShielded: boolean;
  /** The burn the diablerie just committed, credited to the diablerist —
   *  what "after this acting vampire burns another vampire" reads
   *  (Draught of the Soul, RTR 19991206). */
  burns?: BurnRecord[];
  /** Set by Rebirth: no blood hunt may be called. */
  noBloodHunt?: boolean;
}

/** A vampire would be burned. Abandoning the Flesh can replace the burn;
 *  Blood Hunt never opens this frame. A diablerie continuation is held here
 *  so declining performs the ordinary burn and resumes its remaining steps,
 *  while using the card cancels the diablerie before DiablerieCommitted. */
export interface MinionBurnFrame {
  kind: "minionBurn";
  minion: MinionId;
  offerSeat: SeatId;
  cycle: ImpulseCycle;
  replacementUsed?: boolean;
  /** An ally about to be burned in combat: only Heaven's Gate fits. */
  gateOnly?: boolean;
  gateSource?: MinionId | null;
  /** Offered before the diablerie's own steps: only Reform Body fits. */
  reformOnly?: boolean;
  /** Consume the Dead's window: any Methuselah with the card in hand and a
   *  ready Nagaraja may remove the burning minion (or one of its retainers,
   *  or — `retainer` — the burning retainer itself, whose card id is then
   *  also `minion`) from the game instead. Opens after Reform Body and
   *  Abandoning the Flesh were declined; never for a diablerie.
   *  docs/consume-the-dead-design.md */
  consumeOffer?: boolean;
  retainer?: CardInstanceId;
  /** The burn that follows a declined offer keeps the credit it had. */
  uncredited?: boolean;
  diablerie?: {
    diablerist: MinionId;
    victim: MinionId;
    fromSuccessfulAction: boolean;
  };
}

/**
 * "The card asks one Methuselah a question" (docs/choice-frames-design.md)
 * — a choice that is part of a card's own resolution: not an action, not a
 * card play, not a referendum. Only `seat` decides, immediately, with no
 * impulse cycle: nobody responds to which vampire you picked.
 */
export interface ChoiceFrame {
  kind: "choice";
  seat: SeatId;
  /** The card that raised it — the dispatch target for options/apply. */
  cardName: string;
  cardId: CardInstanceId;
  /** Which question, for cards that raise more than one. */
  key: string;
  /** Context fixed when the question was raised. */
  params: Record<string, string>;
  /** "You can …" offers a decline; "choose a …" does not (and the frame
   *  pops harmlessly when there is nothing to choose). */
  optional: boolean;
}

/**
 * About to enter a follow-up combat queued after a preceding combat
 * (Obedience, docs/end-action-design.md §4b). The pending combat stays on
 * the enclosing action/turn frame; this frame only owns the reaction impulse
 * before that combat starts.
 */
export interface PreCombatFrame {
  kind: "preCombat";
  seat: SeatId;
  acting: MinionId;
  opposing: MinionId;
  cycle: ImpulseCycle;
}

export interface CardPlayFrame {
  kind: "cardPlay";
  card: CardInstance;
  seat: SeatId;
  minion: MinionId | null;
  mode: DisciplineLevel | null;
  /** Handler-specific choices made at play time (e.g. Deflection target). */
  params: Record<string, string>;
  /** True when this play announces an action (action cards): cost and the
   *  once-per-turn record are deferred to the action, and a cancel means
   *  the minion never locks and may replay the card (p. 16). */
  asAction: boolean;
  /** Counters spent from cards on the minion instead of blood (Fatuus
   *  Mastery): returned if a cancel says no cost is paid. */
  paidFromCards?: Array<{ cardId: CardInstanceId; blood: number }>;
  /** Played off a card that says the played card is then removed from the
   *  game (Light Intensifying Goggles). */
  removeAfterPlay?: boolean;
  /** True for master cards — cancel-as-played effects check this. */
  isMaster: boolean;
  /** Printed card type, denormalized beside `isMaster` for the same
   *  reason: a cancel-as-played effect names the type it may cancel
   *  ("cancel a COMBAT card requiring Auspex", "cancel a REACTION card…",
   *  Hide the Mind). A dual-typed card is both, which matches the printed
   *  type line. docs/discipline-filtered-design.md §5 */
  isCombat: boolean;
  /** The played card requires a Discipline (Botched Move's trigger). */
  requiresDiscipline?: boolean;
  /** A cancel that Dark Influences' shield does not answer (Botched Move,
   *  LSJ 20081120-2). */
  shieldExempt?: boolean;
  isReaction: boolean;
  /** This play declares a STRIKE (its mode's window is
   *  `combat.chooseStrike`), denormalized for the same reason as the
   *  flags above: "cancel a strike card as it is played" (The Vozhd of
   *  Gravesend) must not read another card's spec. Optional, so every
   *  existing fixture and saved log is untouched.
   *  docs/vozhd-allies-design.md §5 */
  isStrike?: boolean;
  /** Printed keywords ("Grapple.", "Aim."), denormalized at push for the
   *  same reason as the flags above — Sword of the Archangel cancels "a
   *  grapple or aim card". docs/weapon-riders-design.md §5 */
  keywords?: string[];
  /** This play would RESTRICT THE OPPOSING MINION'S CHOICE OF STRIKES
   *  this round — "cannot use equipment", "hand strikes only". The same
   *  denormalization as `isStrike` and for the same reason: Groundfighting
   *  cancels by this property and must not read another card's spec.
   *  The rulings scope it tightly (it is NOT range, maneuvers, dodges,
   *  additional strikes, equipment destruction or Discipline
   *  restrictions) [LSJ 20050221]. docs/cancel-in-combat-design.md §3 */
  restrictsStrikeChoice?: "strikes" | "equipment";
  /** Frenzy keyword (p. 32), denormalized for the same reason: a frenzy
   *  card's effects have to be identifiable once applied, so the ops that
   *  aim one at the opposing combatant can tag what they set.
   *  docs/round-recurring-combat-design.md §6 */
  isFrenzy: boolean;
  /** For a frenzy card, whether this play is used ON the other combatant
   *  (Terror Frenzy) rather than on its own player (Rage of Apedemak) —
   *  the question "cancel a frenzy card as it is played ON a Salubri you
   *  control" (Meditative Grove) asks, denormalized so no card has to
   *  read another card's spec. docs/blood-locations-design.md §6 */
  frenzyOnOpponent?: boolean;
  /** "Their controller can burn N pool to CANCEL this card as it is
   *  played" (Golconda: Inner Peace; True Love's Face superior wants the
   *  same with a different payer).
   *
   *  A cancel paid in POOL by a Methuselah, with no card involved — every
   *  other cancel in the engine is a card cancelling a card. It is a
   *  built-in option (`cancelpay:<cardId>`) rather than a ChoiceFrame,
   *  because the as-played window already cycles every seat and the payer
   *  is therefore already being asked — the Dawn Operation ruling.
   *  docs/cross-table-masters-design.md §2 */
  payToCancel?: {
    /** `"any"` — "ANY Methuselah can cancel this card as it is played by
     *  burning 2 pool" (Personal Involvement); the payer is then whoever
     *  takes the option. docs/out-of-turn-cancels-design.md §6 */
    seat: SeatId | "any";
    pool: number;
    /** "They can DISCARD TWO COMBAT CARDS to cancel this card as it is
     *  played" (Target Vitals) — the same gate, a different currency.
     *  docs/round-end-design.md §3 */
    discardCombatCards?: number;
    /** "(the cost of this card is not paid in that case)" — Personal
     *  Involvement. Golconda prints nothing of the kind, so the default
     *  stays the general rule: a cancelled non-action card's cost is paid. */
    refundsCost?: boolean;
    /** The payer is a minion, in blood or life. */
    minionBlood?: { minion: MinionId; amount: number };
    /** The seat this card would hurt, if it would hurt one — open
     *  information read off the board, so a bot can tell whether paying is
     *  for itself or for somebody else. */
    harms?: SeatId;
  };
  /** An EVENT card (p. 37) — denormalized like `isMaster`, because "a
   *  minion card" is "any library card that is not a master, or event
   *  card" (p. 43) and Not to Be cancels events.
   *  docs/out-of-turn-cancels-design.md §2 */
  isEvent?: boolean;
  /** A Gehenna card (Emergency Preparations cancels one). */
  isGehenna?: boolean;
  /** An out-of-turn master (Wash refunds the master phase action NEXT
   *  master phase for one of these, now for any other). */
  isOutOfTurnMaster?: boolean;
  /** This play is itself a card CANCELLING the play beneath it — what
   *  Dark Influences' shield answers, and what `cancelPendingCard` checks a
   *  resolving card declared. docs/out-of-turn-cancels-design.md §4 */
  cancels?: boolean;
  /** This play CHANGES THE TARGET OF A BLEED, in the mode chosen — what Two
   *  Wrongs' shield and Contingency Planning answer. Per mode: Murmur of the
   *  False Will's modifier half does not. docs/bleed-redirects-design.md §1 */
  redirectsBleed?: boolean;
  /** Where this card's replacement draw was HELD by its own "do not
   *  replace until …" clause, so a cancel can release it: the clause is
   *  cancelled with the card and the card is replaced normally
   *  [LSJ 20080630]. docs/out-of-turn-cancels-design.md §5 */
  heldReplacement?: HeldReplacement;
  /** "The card on him cannot be canceled" (Shadow Court Satyr): cancel
   *  effects see no pending card. A cancel the card itself prints
   *  (`payToCancel`) is unaffected. */
  uncancelable?: boolean;
  /** The card lies on this card in play and goes back there once filed
   *  (Shadow Court Satyr). */
  returnToStore?: CardInstanceId;
  /** KRCG abbreviations of the Disciplines this card's chosen mode
   *  requires, denormalized when the frame is pushed so a
   *  cancel-as-played effect can filter by them ("cancel a combat card
   *  requiring Auspex", Hide the Mind) with a plain array read.
   *  docs/discipline-filtered-design.md §2 */
  requires: string[];
  /** What this play ACTUALLY cost, after every play-cost modifier
   *  (docs/play-cost-design.md §3). Recorded rather than recomputed so a
   *  refund returns what was paid — a `once` modifier is consumed at
   *  payment, so recomputing at cancel time would give a different
   *  answer. Zero for an action card, which pays at resolution. */
  paid: { blood: number; pool: number };
  canceled: boolean;
  cycle: ImpulseCycle;
}

export type Frame =
  | TurnFrame
  | ActionFrame
  | PreCombatFrame
  | BlockAttemptFrame
  | CombatFrame
  | CardPlayFrame
  | ReferendumFrame
  | DiablerieOfferFrame
  | TorporBlockWindowFrame
  | EquipBlockWindowFrame
  | DiablerieInterruptFrame
  | DiablerieSuccessFrame
  | MinionBurnFrame
  | ChoiceFrame
  | OustFrame
  | TorporFrame;

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

export interface CommandLogEntry {
  seq: number;
  seat: SeatId;
  option: string;
}

export interface GameState {
  /** "The next predator will earn this much pool for ousting their prey"
   *  (Political Flux), instead of the usual 6. */
  nextOustReward?: number;
  /** Hand size each seat was last filled to from victory points (The Bitter
   *  and Sweet Story): p. 7 draws or discards follow a CHANGE. */
  victoryHandSize?: Record<string, number>;
  /** Clockwise table order; the prey of seats[i] is the next standing seat
   *  clockwise (p. 15). */
  seats: SeatState[];
  edge: SeatId | null;
  frames: Frame[];
  eventLog: GameEvent[];
  /** The seat whose turn is open now, and the event-log index at which each
   *  seat's last turn ENDED (the next turn began). "Since your last turn"
   *  (Toy Chest Test) reads these. */
  openTurnSeat?: SeatId;
  lastTurnEndedAt?: Partial<Record<SeatId, number>>;
  /** The event-log index at which each seat's two latest influence phases
   *  BEGAN, oldest first ([previous, current]). "During your NEXT influence
   *  phase" after an event at index i (Qufur am-Heru) is the one whose
   *  start is the first at or above i: previous < i <= current (a
   *  `burnedAt` is the log length just after its event, so a tie means
   *  the event came before the phase opened).
   *  docs/ash-heap-abilities-design.md */
  influenceBeganAt?: Partial<Record<SeatId, number[]>>;
  /** The next event-log index when each seat's last minion phase ended.
   *  Chameleon accepts an actual entry at or after this boundary: "entered
   *  play since your last minion phase". docs/chameleon-design.md §3 */
  lastMinionPhaseEndedAt?: Partial<Record<SeatId, number>>;
  /** Clans for which the Blood Curse does not bar diablerie for this game.
   * The trait itself and any other diablerie restrictions are unaffected. */
  bloodCurseDiablerieExceptions?: string[];
  /** The most recent referendum that reached its tally, and the votes each
   *  vampire cast in it: "a vampire who cast any votes in the most recent
   *  referendum (must be since your last turn)" (Tribunal Judgment). A
   *  cancelled referendum is never tallied and leaves none (owner ruling
   *  2026-10-24). docs/vampire-votes-design.md §4.6 */
  lastReferendum?: { turnNumber: number; votesByMinion: Record<MinionId, number> };
  /** Successful diablerie actions awaiting their end-of-action cleanup.
   *  Trophy: Diablerie burns every copy on these diablerists, including a
   *  trophy retrieved from a zone during this same resolution. */
  completedDiablerieActions?: MinionId[];
  /** Charming Lobby: the next political referendum called by ANY vampire
   *  passes automatically. Consumed when that referendum is created. */
  autoPassNextReferendum?: boolean;
  /** Reversal of Fortunes: turns pass the other way; prey stays left. */
  turnOrderReversed?: boolean;
  /** Anathema burns waiting for the current effect to finish. */
  pendingAnathema?: Array<{ minion: MinionId; opponent: SeatId }>;
  /** Tension in the Ranks drains captured before their minions left ready,
   *  paid at the settle boundary. Multiple simultaneous records are ordered
   *  by the acting Methuselah [LSJ 20090208-2]. Plain data for save/replay.
   *  docs/pool-drain-design.md §11 */
  pendingLeaveReadyDrains?: Array<{
    cardId: CardInstanceId;
    cardName: string;
    minion: MinionId;
    /** Kept for the order prompt after the minion has left play. */
    minionName: string;
    controller: SeatId;
    amount: number;
  }>;
  /** Veles' Hunt failed once. */
  velesHuntsBarred?: boolean;
  /** Last Stand: who takes the turn after this one. */
  nextTurnSeat?: SeatId;
  /** A PASSED referendum whose effect is still being applied. Opened just
   *  before `applyReferendum`, closed by settle once the frame stack is back
   *  to `depth` — so it spans every choice the effect raises: Ancient
   *  Influence pays out only when the LAST seat answers. `lost` is each
   *  seat's ACTUAL pool decrease while it is open (Poison Pill measures it).
   *  Plain data, so a save taken mid-effect resumes it.
   *  docs/referendum-outcomes-design.md §4.1 */
  referendumAftermath?: {
    actionId: ActionId;
    caller: SeatId;
    callingMinion: MinionId | null;
    depth: number;
    lost: Record<SeatId, number>;
    riders: ReferendumAfterEffect[];
    /** The resolved frame, retained for the post-effect payout impulse.
     *  Plain data so a save during the referendum effect can resume it. */
    frame: ReferendumFrame;
    /** Each seat's predator when the referendum was called, read before
     *  any oust rewires the table (Donald Cargill still applies if the
     *  predator is ousted by the referendum, LSJ 20090115-2). */
    predatorAtCall?: Record<SeatId, SeatId>;
  };
  /** A resolved referendum waiting for every effect/hook choice to finish
   *  before its post-effect payout impulse can open. */
  referendumAfterEffects?: {
    frame: ReferendumFrame;
    depth: number;
  };
  /** Event card NAMES put into play this game. *"Each event card may only
   *  be played once each game"* (p. 37) — a bar that outlives the card
   *  itself (it still bars a second copy after the first is burnt), so it
   *  lives on the game rather than on a seat or a card.
   *  docs/events-design.md §1 */
  eventsPlayed?: string[];
  /** *"Do not replace as long as this card is in play"* (Dragonbound) —
   *  the replacement draw waits on the card LEAVING PLAY, which is not a
   *  phase and not an action, so it cannot be counted on a seat the way
   *  `delayedDraws` is. Keyed by the card that is holding it up.
   *  docs/gehenna-events-design.md §3 */
  drawWhenLeavesPlay?: Array<{ seat: SeatId; cardId: CardInstanceId }>;
  /** *"Do not replace until a vampire commits diablerie / moves from torpor
   *  to the ready region / until your prey is ousted"* — a replacement draw
   *  waiting on a CONDITION rather than a phase. Released at the one event
   *  that answers it, and *"is not replaced until the condition is met,
   *  even if [the card] is burned"* [LSJ 20080805] — so it is held on the
   *  game, not on the card. docs/gehenna-taxes-design.md §1 */
  drawWhenCondition?: Array<{ seat: SeatId; until: DelayedDrawCondition }>;
  /** Replaying (seq, option) pairs through the same engine version and RNG
   *  seed reproduces the game exactly (§7). */
  commandLog: CommandLogEntry[];
  decisionSeq: number;
  rngState: number;
  /** Counter behind generated action ids. Part of the state, like
   *  `rngState`, so that replaying a command log in a fresh engine — undo,
   *  a loaded save, a batch of AI games in one process — reproduces the
   *  SAME ids, not just the same game. Optional: undefined means 0, so
   *  existing fixtures need no change. */
  idSeq?: number;
  /**
   * WHO HAS LOOKED AT WHICH CARD — seat → the card instances that seat has
   * been shown and therefore still knows.
   *
   * This is the one thing structural masking cannot express, and it was
   * recorded as a gap from the day `PlayerView` was finished: an effect
   * that reveals a hand means the viewer keeps knowing those cards
   * afterwards, and `redactFor` is a pure function of the ZONE a card is
   * in, which has not changed.
   *
   * It became real with Revelations (101627): "look at your prey's hand
   * and discard one card of your choice from it". A hotseat human simply
   * remembers the cards they saw and did not take; an AI seat had nothing
   * to remember them with.
   *
   * Keyed by CARD INSTANCE, and deliberately never expired. You saw that
   * physical card; while it stays where it was, you still know it, and if
   * it is played or discarded it becomes public anyway. Optional — the
   * `idSeq` precedent — so every fixture and saved command log is
   * untouched. docs/knowledge-design.md
   */
  knowledge?: Record<SeatId, CardInstanceId[]>;
  /** Engine safeguard (not a game rule): a turn limit after which the game
   *  ends with no winner. Used by the fuzz harness; null = unlimited. */
  maxTurns: number | null;
  /**
   * TABLE RULE: every seat's deck list is public, as at a tournament that
   * publishes decklists. Copied from `GameSetup.openDecklists` by
   * `buildGame`, and ABSENT when off, so every snapshot, save and log made
   * before it existed is byte-identical. Read in one place only:
   * `redactFor` keeps each seat's `deckList` for every viewer when it is
   * true. Composition only — never a hand, a library order or which
   * vampire is face down. openspec boty-2-liga, open-decklists.
   */
  openDecklists?: boolean;
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export function getSeat(state: GameState, id: SeatId): SeatState {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`unknown seat: ${id}`);
  return seat;
}

export function getMinion(state: GameState, id: MinionId): MinionState {
  const m = findMinion(state, id);
  if (!m) throw new Error(`unknown minion: ${id}`);
  return m;
}

/** Null-safe lookup — a burned minion (ally) simply no longer exists. */
export function findMinion(state: GameState, id: MinionId): MinionState | null {
  for (const seat of state.seats) {
    const m = seat.minions.find((x) => x.id === id);
    if (m) return m;
  }
  for (const frame of state.frames) {
    if (frame.kind !== "action") continue;
    const pseudo = frame.pseudoMinions?.[id];
    if (pseudo) return pseudo;
  }
  return null;
}

/**
 * The action underway for everything a card or a view asks: the innermost action frame, EXCEPT while its own
 * referendum sits above it. A political action's referendum is part of the action
 * (docs/referendum-in-action-design.md), but every polling rule was written for "the action frame has popped"
 * — the referendum is answered by the referendum frame (`callingMinion`, `caller`), as it always was.
 */
export function currentAction(state: GameState): ActionFrame | null {
  for (let i = state.frames.length - 1; i >= 0; i--) {
    const f = state.frames[i]!;
    if (f.kind === "referendum") {
      const below = state.frames.slice(0, i).reverse().find((g): g is ActionFrame => g.kind === "action");
      if (below?.awaitingReferendum && below.actionId === f.actionId) return null;
    }
    if (f.kind === "action") return f;
  }
  return null;
}

export function standingSeats(state: GameState): SeatState[] {
  return state.seats.filter((s) => !s.ousted);
}

/**
 * Whose game TURN it is — the turn frame sits at the bottom of the stack.
 *
 * Not the same question as "whose decision is it": most phase windows are
 * offered to every seat in impulse order, so a seat can be answering
 * something in the middle of somebody else's turn. Cards that say "during
 * your X phase" compare their controller to this.
 *
 * Here rather than only inside the engine because a second caller
 * appeared — the pass timer has to know whether a decision is off-turn
 * (docs/pass-timeout-design.md §2) — and one question asked in two places
 * drifts. `VtesEngine.turnSeat` delegates to it.
 */
export function turnSeatOf(state: GameState): SeatId {
  const tf = state.frames[0];
  return tf && tf.kind === "turn" ? tf.seat : state.seats[0]!.id;
}

export function findUncontrolled(
  state: GameState,
  seatId: SeatId,
  minionId: MinionId,
): UncontrolledEntry {
  const entry = getSeat(state, seatId).uncontrolled.find(
    (u) => u.card.id === minionId,
  );
  if (!entry) throw new Error(`no uncontrolled vampire ${minionId} for ${seatId}`);
  return entry;
}

export function isReady(m: MinionState): boolean {
  // A vampire GOING to torpor has left the ready region already — the
  // combat it was in ends — even though it has not arrived (Minor Boon's
  // window). docs/boons-design.md §4
  return !m.inTorpor && !m.torporPending && m.incapacitated !== true;
}

/** May act/block/react without a wake: ready and unlocked. With a wake, a
 *  locked minion may block and react (but is still locked, p. 44). */
export function canReact(m: MinionState): boolean {
  // Expulsion's "cannot play reaction cards, block …" is read here because
  // this predicate gates BOTH reaction enumeration and blockOptions — one
  // chokepoint for two of the card's three verbs (the third, casting
  // votes, is read in the vote enumeration).
  if (m.expelledThisTurn) return false;
  return isReady(m) && (!m.locked || m.awake);
}

/** Printed Black Hand, or made so by a card in play (Blooding). */
export function isSeraph(m: MinionState): boolean {
  return m.seraph === true || m.attached.some((p) => p.statics.grantsSeraph === true);
}

/** "Cannot receive any title" (Lena Rowe). */
export function cannotReceiveTitle(m: MinionState): boolean {
  return m.attached.some((p) => p.statics.noTitle === true);
}

export function isBlackHand(m: MinionState): boolean {
  return m.blackHand === true || m.attached.some((p) =>
    p.statics.grantsBlackHand === true ||
    (p.statics.grantsBlackHandWhileControlled === true && m.inUncontrolledRegion !== true && m.sect === "sabbat"),
  );
}

/** May take an action: ready, unlocked, and not a just-recruited ally
 *  (p. 22 — the flag never gates blocking or reacting). */
export function isInfernal(m: MinionState): boolean {
  return m.infernal === true || m.attached.some((p) => p.statics.infernal);
}

export function canAct(m: MinionState): boolean {
  if (!isReady(m) || m.locked || m.cannotActThisTurn || m.gatedThisTurn) return false;
  if (m.attached.some((p) => p.statics.cannotTakeActions)) return false;
  // The rulebook's "stuck" vampire (p. 47): a vampire with no blood MUST
  // hunt (p. 21), and all mandatory actions come before any others
  // (p. 19) — so one barred from hunting again this turn (Change of
  // Target) has an outstanding mandatory action it can never take, and
  // can perform NO action at all. Gated here rather than at each
  // enumerator so a card action cannot slip past it.
  // docs/end-action-design.md §4
  if (mustHunt(m) && (m.cannotRepeat ?? []).includes("hunt")) {
    return false;
  }
  return true;
}

/**
 * Does this vampire owe a MANDATORY hunt: "a ready vampire with no blood
 * must hunt" (p. 19), or "during this vampire's minion phase, he or she
 * must hunt, even if at capacity" (XTC-Laced Blood).
 *
 * The card's obligation is one hunt per minion phase, so announcing one
 * discharges it — `huntedThisPhase` is set at announcement, the Thirst
 * reading [LSJ 20050727]. The hungry vampire's is not: still at 0 blood,
 * they still must hunt. One question for the option list, the stuck-vampire
 * gate above, Uncontrolled Impulse's count and Restricted Vitae, which
 * would otherwise each spell it. docs/hunt-success-design.md §4
 */
export function mustHunt(m: MinionState): boolean {
  if (m.kind !== "vampire") return false;
  if (m.blood === 0 || m.mustHuntThisTurn) return true;
  return m.huntedThisPhase !== true && m.attached.some((p) => p.statics.mustHunt === true);
}

/** Whether the next maneuver may change the range in its only possible direction. */
export function canUseCombatManeuver(cf: CombatFrame, side: "acting" | "opposing"): boolean {
  const bans = cf.frenzyDirection?.[side];
  if (cf.round === 1 && cf.noManeuverFirstRound?.[side]) return false;
  return !cf.restrict[side].maneuver && !(cf.range === "long" ? bans?.close : bans?.long);
}

/** Whether a press may be used for the requested direction. */
export function canUseCombatPress(cf: CombatFrame, side: "acting" | "opposing", toContinue: boolean): boolean {
  const bans = cf.frenzyDirection?.[side];
  return !cf.restrict[side].press && !cf.pressBarRound?.[side] &&
    !(toContinue ? bans?.continue : bans?.end) && !(!toContinue && cf.frenzyEndBarRound?.[side]);
}

/** Is this side barred from using equipment (this combat, or this round)? */
export function equipmentBarred(cf: CombatFrame, side: "acting" | "opposing"): boolean {
  return cf.restrict[side].equipment || cf.equipmentBarRound?.[side] === true;
}

/** Is a prevention source requiring `disciplines` (empty: no Discipline,
 *  e.g. equipment) barred from touching this damage? */
export function preventionBarred(
  pd: { noPreventBy?: string[]; preventOnlyBy?: string[]; onlyEquipmentPrevents?: boolean },
  disciplines: readonly string[],
): boolean {
  if (pd.noPreventBy?.length && disciplines.some((d) => pd.noPreventBy!.includes(d))) return true;
  if (pd.preventOnlyBy?.length && !disciplines.some((d) => pd.preventOnlyBy!.includes(d))) return true;
  return false;
}

/** The four Sabbat Paths of Enlightenment (VEKN rulebook §6, 2025-06-12). */
export const SABBAT_PATHS = [
  "Caine",
  "Cathari",
  "Death and the Soul",
  "Power and the Inner Voice",
] as const;

export type SabbatPath = (typeof SABBAT_PATHS)[number];

/**
 * The Sabbat Path a vampire currently receives the benefits of, or `null`.
 *
 * VEKN rulebook ("Paths of Enlightenment"):
 * - "Only Sabbat vampires can follow one of the four Paths of Enlightenment"
 * - "A vampire must be Sabbat to receive the benefits of the above Paths. If
 *   a Sabbat vampire following a Sabbat Path changes their sect, they lose
 *   the benefit of the Path until they change their sect back to Sabbat."
 *
 * `MinionState.path` retains the printed or joined Path across temporary sect
 * changes (`Fall of the Sabbat`, sect overrides, round-trip sect changes);
 * every gameplay Path reader funnels through this helper.
 * docs/paths-of-enlightenment-design.md
 */
export function vampirePath(
  m: Pick<MinionState, "kind" | "sect" | "path"> | null | undefined,
): string | null {
  return m && m.kind === "vampire" && m.sect === "sabbat" && m.path ? m.path : null;
}
