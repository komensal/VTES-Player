/**
 * Equipment whose text no `CardSpec` clause expresses. Each is
 * `compileSpec(spec)` plus its own hooks.
 */

import type { CardHandler, ChoiceFrame, EngineOps, GameState, LegalOption, PermanentInPlay, SeatId } from "../../engine/index.ts";
import { cannotBeEquipped, capacityOf, disciplinesOf, findMinion, getSeat, isReady, predatorOf, preyOf } from "../../engine/index.ts";
import { compileSpec, meetsRequirements } from "./compile.ts";
import type { CardSpec } from "./spec.ts";

type Owner = { seat: SeatId; minion: string | null };

const controllerOf = (entry: PermanentInPlay, owner: Owner): SeatId => entry.controller ?? owner.seat;

/** Chains a hook onto what `compileSpec` already installed. */
function extend(base: CardHandler, extra: Partial<CardHandler>): CardHandler {
  return { ...base, ...extra };
}

function answer(name: string, cardId: string, key: string, suffix: string, label: string, params: Record<string, string>): LegalOption {
  return { id: `choice:${name}:${cardId}:${key}:${suffix}`, kind: "answerChoice", label, params };
}

function findAttached(ops: { state: import("../../engine/index.ts").GameState }, cardId: string): PermanentInPlay | undefined {
  return ops.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached)).find((p) => p.card.id === cardId);
}

/** "Choose a minion your prey controls. The chosen minion cannot block the
 *  minion with this equipment." Chosen once; it travels with the card. */
function incriminatingVideotape(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      const seat = controllerOf(entry, owner);
      if (getSeat(ops.state, preyOf(ops.state, seat)).minions.length === 0) return;
      ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "tape", optional: false });
    },
    choiceOptions(frame, state) {
      return getSeat(state, preyOf(state, frame.seat)).minions.map((m) =>
        answer(spec.name, frame.cardId, "tape", m.id, `${spec.name}: ${m.name} cannot block the bearer`, { target: m.id }),
      );
    },
    applyChoice(_frame, choice, ops) {
      const entry = findAttached(ops, _frame.cardId);
      if (entry && choice.params["target"]) entry.chosenMinion = choice.params["target"];
    },
  });
}

/** "Once each turn, this vampire can unlock after rescuing a vampire from
 *  torpor." The discount and the Discipline are statics. */
function ritualGoblet(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    onBearerRescued(entry, owner, ops) {
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (!m || !m.locked || entry.usedThisPhase) return;
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "goblet", optional: true });
    },
    choiceOptions(frame) {
      return [answer(spec.name, frame.cardId, "goblet", "unlock", `${spec.name}: unlock`, {})];
    },
    applyChoice(frame, _choice, ops) {
      const entry = findAttached(ops, frame.cardId);
      const holder = ops.state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === frame.cardId));
      if (!entry || !holder?.locked) return;
      entry.usedThisPhase = true;
      ops.emit({ type: "MinionUnlocked", minion: holder.id });
    },
  });
}

/** "At the end of your master phase, if you did not play a master card from
 *  your hand this phase, this vampire burns 1 blood." */
function winchesterMansion(spec: CardSpec): CardHandler {
  return extend(compileSpec(spec), {
    onMasterPhaseEnd(entry, owner, turnSeat, played, ops) {
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (!m || played || turnSeat !== controllerOf(entry, owner) || m.blood < 1) return;
      ops.emit({ type: "BloodBurned", minion: m.id, amount: 1 });
    },
  });
}

/** "If this vampire is locked during your master phase, burn this equipment." */
function textbookDamnation(spec: CardSpec): CardHandler {
  const burnIfLocked = (entry: PermanentInPlay, owner: Owner, turnSeat: SeatId, ops: EngineOps): void => {
    const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
    if (m?.locked && turnSeat === controllerOf(entry, owner)) ops.burnPermanent(entry.card.id);
  };
  return extend(compileSpec(spec), {
    onMasterPhase: burnIfLocked,
    onMasterPhaseEnd(entry, owner, turnSeat, _played, ops) {
      burnIfLocked(entry, owner, turnSeat, ops);
    },
  });
}

/** "Put 4 blood counters on this card. During your unlock phase, if the
 *  vampire with this equipment is ready, you may move 1 blood from this card
 *  to this vampire. Burn this card when it has no counters." */
function cooler(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    abilityOptions(entry, owner, ctx) {
      const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (ctx.window !== "turn.unlock" || ctx.seat !== controllerOf(entry, owner) || ctx.turnSeat !== ctx.seat) return out;
      if (!m || !isReady(m) || entry.usedThisPhase || (entry.counters ?? 0) < 1) return out;
      return [...out, { id: `ability:${spec.name}:${entry.card.id}:sip`, kind: "useAbility", label: `${spec.name}: move 1 blood to ${m.name}`, source: entry.card.id, params: { do: "sip" } }];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "sip" || !owner.minion) return base.useAbility?.(entry, owner, choice, ops);
      entry.usedThisPhase = true;
      ops.emit({ type: "BloodGained", minion: owner.minion, amount: 1 });
      ops.addCounters(entry.card.id, -1);
    },
  });
}

/** "Add 1 counter to this card after this Salubri performs a successful
 *  action. … You can remove this ready Salubri from the game to move these
 *  counters to your pool, except during an action." */
function journalOfHrorsh(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      // "Equipping it does not put a counter on it" [LSJ 20100207-2].
      const equipping = ops.action();
      if (equipping) entry.chosen = String(equipping.actionId);
    },
    onActionResolved(entry, owner, info, ops) {
      base.onActionResolved?.(entry, owner, info, ops);
      if (entry.chosen === String(info.actionId)) return;
      if (info.success && owner.minion === info.acting) ops.addCounters(entry.card.id, 1);
    },
    abilityOptions(entry, owner, ctx) {
      const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (ctx.action || ctx.combat || ctx.referendum || !ctx.window.startsWith("turn.")) return out;
      if (ctx.seat !== controllerOf(entry, owner) || !m || !isReady(m) || (entry.counters ?? 0) < 1) return out;
      return [...out, { id: `ability:${spec.name}:${entry.card.id}:depart`, kind: "useAbility", label: `${spec.name}: remove ${m.name} from the game, gain ${entry.counters} pool`, source: entry.card.id, params: { do: "depart" } }];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "depart" || !owner.minion) return base.useAbility?.(entry, owner, choice, ops);
      const amount = entry.counters ?? 0;
      const seat = controllerOf(entry, owner);
      ops.removeMinionFromGame(owner.minion);
      ops.emit({ type: "PoolGained", seat, amount });
    },
  });
}

/** "You can put a second Dagger from your hand or ash heap on this minion
 *  after they equip this Dagger from your hand." Still allowed for a Dagger
 *  equipped in another way from hand [LSJ 20100421]. */
function dagger(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      const equipping = ops.action();
      // An equip from hand with no action of the Dagger's own (Concealed
      // Weapon, a card that equips): equipped, and it just left the hand.
      const left = [...ops.state.eventLog].reverse().find((e) => e.type === "CardLeftZone" && e.cardId === entry.card.id);
      const fromHand = ops.enterPlayEquipped === true && left?.type === "CardLeftZone" && left.zone === "hand";
      if (!owner.minion || (equipping?.card?.instance.id !== entry.card.id && !fromHand)) return;
      const seat = getSeat(ops.state, controllerOf(entry, owner));
      if (![...seat.hand, ...(seat.ashHeap ?? [])].some((c) => c.name === spec.name && c.id !== entry.card.id)) return;
      ops.raiseChoice({ seat: seat.id, cardName: spec.name, cardId: entry.card.id, key: "second", optional: true });
    },
    choiceOptions(frame, state) {
      const seat = getSeat(state, frame.seat);
      const found = [
        ...seat.hand.map((c) => ({ c, zone: "hand" })),
        ...(seat.ashHeap ?? []).map((c) => ({ c, zone: "ashHeap" })),
      ].filter((x) => x.c.name === spec.name && x.c.id !== frame.cardId);
      return found.map((x) => answer(spec.name, frame.cardId, "second", x.c.id, `${spec.name}: put a second from your ${x.zone === "hand" ? "hand" : "ash heap"}`, { card: x.c.id, zone: x.zone }));
    },
    applyChoice(frame, choice, ops) {
      const holder = ops.state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === frame.cardId));
      const first = holder?.attached.find((p) => p.card.id === frame.cardId);
      const id = choice.params["card"];
      if (!holder || !first || !id) return;
      const zone = choice.params["zone"] === "hand" ? "hand" as const : "ashHeap" as const;
      ops.emit({ type: "CardLeftZone", seat: frame.seat, cardId: id, name: spec.name, zone });
      ops.putPermanentInPlay({ card: { id, name: spec.name }, seat: frame.seat, attachTo: holder.id, statics: {}, tags: [...first.tags] });
      if (zone === "hand") ops.drawUpToHandSize(frame.seat);
    },
  });
}

const abilityOf = (name: string, entry: PermanentInPlay, key: string, label: string, params: Record<string, string> = {}): LegalOption => ({
  id: `ability:${name}:${entry.card.id}:${key}`,
  kind: "useAbility",
  label: `${name}: ${label}`,
  source: entry.card.id,
  params: { do: key.split(":")[0]!, ...params },
});

/** Once per Methuselah's turn, whoever's turn it is. */
const stamp = (state: import("../../engine/index.ts").GameState): string => {
  const t = state.frames[0];
  return t?.kind === "turn" ? `${t.turnNumber}:${t.seat}` : "";
};

/** "During any Methuselah's unlock phase, you can look at the top card of that
 *  Methuselah's library; if it is a master card, this vampire can burn 1 blood
 *  to burn it." */
function weirdingStone(spec: CardSpec): CardHandler {
  return extend(compileSpec(spec), {
    abilityAnySeat: true,
    abilityOptions(entry, owner, ctx) {
      if (ctx.window !== "turn.unlock" || ctx.seat !== controllerOf(entry, owner) || entry.chosen === stamp(ctx.state)) return [];
      if (getSeat(ctx.state, ctx.turnSeat).library.length === 0) return [];
      return [abilityOf(spec.name, entry, "peek", `look at the top card of ${ctx.turnSeat}'s library`, { of: ctx.turnSeat })];
    },
    useAbility(entry, owner, choice, ops) {
      const of = choice.params["of"]!;
      const top = getSeat(ops.state, of).library[0];
      if (!top) return;
      entry.chosen = stamp(ops.state);
      const seat = controllerOf(entry, owner);
      ops.emit({ type: "CardsRevealed", to: seat, cards: [top.id] });
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (ops.isMasterCardName(top.name) && m && m.blood > 0) {
        ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "stone", params: { of, card: top.id, name: top.name }, optional: true });
      }
    },
    choiceOptions(frame) {
      return [answer(spec.name, frame.cardId, "stone", "burn", `${spec.name}: burn 1 blood to burn ${frame.params["name"]}`, {})];
    },
    applyChoice(frame, _choice, ops) {
      const holder = ops.state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === frame.cardId));
      const of = frame.params["of"]!;
      if (!holder || holder.blood < 1 || getSeat(ops.state, of).library[0]?.id !== frame.params["card"]) return;
      ops.emit({ type: "BloodBurned", minion: holder.id, amount: 1 });
      ops.emit({ type: "LibraryTopBurned", seat: of, cardId: frame.params["card"]!, name: frame.params["name"]! });
    },
  });
}

/** "During your unlock phase, if the bearer is a ready Laibon, you may look at
 *  the top card of any Methuselah's library. If the card does not require a
 *  Discipline, show it to all players, and this Laibon may burn a blood to
 *  allow you to look at that Methuselah's hand." */
function reliquaryBiague(requiresDiscipline: (name: string) => boolean): (spec: CardSpec) => CardHandler {
  return (spec) => extend(compileSpec(spec), {
    abilityOptions(entry, owner, ctx) {
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (ctx.window !== "turn.unlock" || ctx.seat !== ctx.turnSeat || ctx.seat !== controllerOf(entry, owner)) return [];
      if (!m || !isReady(m) || m.sect !== "laibon" || entry.chosen === stamp(ctx.state)) return [];
      return ctx.state.seats.filter((s) => !s.ousted && s.library.length > 0)
        .map((s) => abilityOf(spec.name, entry, `peek:${s.id}`, `look at the top card of ${s.id}'s library`, { of: s.id }));
    },
    useAbility(entry, owner, choice, ops) {
      const of = choice.params["of"]!;
      const top = getSeat(ops.state, of).library[0];
      if (!top) return;
      entry.chosen = stamp(ops.state);
      const seat = controllerOf(entry, owner);
      ops.emit({ type: "CardsRevealed", to: seat, cards: [top.id] });
      if (requiresDiscipline(top.name)) return;
      for (const s of ops.state.seats) if (!s.ousted && s.id !== seat) ops.emit({ type: "CardsRevealed", to: s.id, cards: [top.id] });
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (m && m.blood > 0 && of !== seat) {
        ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "hand", params: { of }, optional: true });
      }
    },
    choiceOptions(frame) {
      return [answer(spec.name, frame.cardId, "hand", "look", `${spec.name}: burn 1 blood to look at ${frame.params["of"]}'s hand`, {})];
    },
    applyChoice(frame, _choice, ops) {
      const holder = ops.state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === frame.cardId));
      if (!holder || holder.blood < 1) return;
      ops.emit({ type: "BloodBurned", minion: holder.id, amount: 1 });
      ops.emit({ type: "CardsRevealed", to: frame.seat, cards: getSeat(ops.state, frame.params["of"]!).hand.map((c) => c.id) });
    },
  });
}

const ASSAMITE = "Banu Haqim";

/** "Choose an Assamite in your ash heap or burn 1 pool to choose an Assamite
 *  in your uncontrolled region. Remove the chosen Assamite from the game or
 *  burn this equipment. Once each turn, except during combat, if the Assamite
 *  bearer is ready, they can burn 1 blood to give you +2 hand size until the
 *  end of the turn." */
function reliquaryShango(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "shango", optional: false });
    },
    choiceOptions(frame, state) {
      const seat = getSeat(state, frame.seat);
      const out: LegalOption[] = [];
      for (const c of seat.ashHeap ?? []) {
        if (c.crypt && c.burntVampire?.clan === ASSAMITE) out.push(answer(spec.name, frame.cardId, "shango", c.id, `${spec.name}: remove ${c.name} (ash heap) from the game`, { ash: c.id }));
      }
      if (seat.pool > 1) {
        for (const u of seat.uncontrolled) {
          if (u.card.clan === ASSAMITE) out.push(answer(spec.name, frame.cardId, "shango", u.card.id, `${spec.name}: burn 1 pool and remove ${u.card.name} from the game`, { vampire: u.card.id }));
        }
      }
      out.push(answer(spec.name, frame.cardId, "shango", "burn", `${spec.name}: burn this equipment`, {}));
      return out;
    },
    applyChoice(frame, choice, ops) {
      const ash = choice.params["ash"];
      const vampire = choice.params["vampire"];
      if (ash) {
        const card = (getSeat(ops.state, frame.seat).ashHeap ?? []).find((c) => c.id === ash);
        if (card) ops.emit({ type: "CardLeftZone", seat: frame.seat, cardId: ash, name: card.name, zone: "ashHeap" });
      } else if (vampire) {
        ops.emit({ type: "PoolBurned", seat: frame.seat, amount: 1 });
        ops.removeUncontrolledFromGame(frame.seat, vampire);
      } else ops.burnPermanent(frame.cardId);
    },
    abilityOptions(entry, owner, ctx) {
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (ctx.combat || ctx.window === "card.asPlayed" || ctx.seat !== controllerOf(entry, owner)) return [];
      if (!m || !isReady(m) || m.clan !== ASSAMITE || m.blood < 1 || entry.chosen === stamp(ctx.state)) return [];
      return [abilityOf(spec.name, entry, "breadth", "burn 1 blood for +2 hand size this turn")];
    },
    useAbility(entry, owner, _choice, ops) {
      if (!owner.minion) return;
      entry.chosen = stamp(ops.state);
      ops.emit({ type: "BloodBurned", minion: owner.minion, amount: 1 });
      ops.addHandSizeBonus({ seat: controllerOf(entry, owner), amount: 2, scope: "turn", cardName: spec.name, cardId: entry.card.id });
      ops.drawUpToHandSize(controllerOf(entry, owner));
    },
  });
}

/** "You may use a master phase action to search your library or ash heap for
 *  an Aye or an Orun and put that card on this Laibon." */
function nkishi(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const NAMES = ["Aye", "Orun"];
  return extend(base, {
    abilityOptions(entry, owner, ctx) {
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      const turn = ctx.state.frames[0];
      if (ctx.window !== "turn.master" || ctx.seat !== ctx.turnSeat || ctx.seat !== controllerOf(entry, owner)) return [];
      if (!m || m.sect !== "laibon" || turn?.kind !== "turn" || turn.masterActionsLeft < 1) return [];
      const seat = getSeat(ctx.state, ctx.seat);
      const out: LegalOption[] = [];
      for (const [zone, pile] of [["library", seat.library], ["ashHeap", seat.ashHeap ?? []]] as const) {
        for (const name of NAMES) {
          const c = pile.find((x) => x.name === name);
          if (c) out.push(abilityOf(spec.name, entry, `fetch:${c.id}`, `put ${name} from your ${zone === "library" ? "library" : "ash heap"} on ${m.name}`, { card: c.id, zone, name }));
        }
      }
      return out;
    },
    useAbility(entry, owner, choice, ops) {
      const { card, zone, name } = choice.params as { card: string; zone: "library" | "ashHeap"; name: string };
      if (!owner.minion) return;
      const seat = controllerOf(entry, owner);
      ops.spendMasterAction();
      ops.emit({ type: "CardLeftZone", seat, cardId: card, name, zone });
      ops.putPermanentInPlay({ card: { id: card, name }, seat, attachTo: owner.minion, statics: {}, tags: [name] });
      if (zone === "library") ops.shuffleLibrary(seat);
    },
  });
}

/** "[nec] Choose a vampire controlled by your prey. The bearer can lock
 *  themselves and burn this equipment during their unlock phase to burn 3
 *  blood from the chosen vampire. [NEC] As above, but any Methuselah's." */
function balefulDoll(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return extend(base, {
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      const seat = controllerOf(entry, owner);
      const bearer = owner.minion ? findMinion(ops.state, owner.minion) : null;
      const wide = !!bearer && disciplinesOf(bearer)["nec"] === "superior";
      const seats = wide ? ops.state.seats.filter((s) => !s.ousted).map((s) => s.id) : [preyOf(ops.state, seat)];
      if (!seats.some((id) => getSeat(ops.state, id).minions.some((m) => m.kind === "vampire"))) return;
      ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "doll", params: { of: seats.join(",") }, optional: false });
    },
    choiceOptions(frame, state) {
      return (frame.params["of"] ?? "").split(",").flatMap((id) => getSeat(state, id).minions)
        .filter((m) => m.kind === "vampire")
        .map((m) => answer(spec.name, frame.cardId, "doll", m.id, `${spec.name}: bind to ${m.name}`, { target: m.id }));
    },
    applyChoice(frame, choice, ops) {
      const entry = findAttached(ops, frame.cardId);
      if (entry && choice.params["target"]) entry.chosenMinion = choice.params["target"];
    },
    abilityOptions(entry, owner, ctx) {
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (ctx.window !== "turn.unlock" || ctx.seat !== ctx.turnSeat || ctx.seat !== controllerOf(entry, owner)) return [];
      if (!m || !isReady(m) || m.locked) return [];
      const victim = entry.chosenMinion ? findMinion(ctx.state, entry.chosenMinion) : null;
      if (!victim) return [];
      return [abilityOf(spec.name, entry, "curse", `lock ${m.name} and burn this to burn 3 blood from ${victim.name}`)];
    },
    useAbility(entry, owner, _choice, ops) {
      const victim = entry.chosenMinion ? findMinion(ops.state, entry.chosenMinion) : null;
      if (!owner.minion || !victim) return;
      ops.emit({ type: "MinionLocked", minion: owner.minion });
      const amount = Math.min(3, victim.blood);
      ops.burnPermanent(entry.card.id);
      if (amount > 0) ops.emit({ type: "BloodBurned", minion: victim.id, amount });
    },
  });
}

/** "The vampire with this location may burn X blood before range is determined
 *  on the first round of a combat to get X optional maneuvers." */
function villersAbbey(spec: CardSpec): CardHandler {
  return extend(compileSpec(spec), {
    abilityOptions(entry, owner, ctx) {
      const cf = ctx.combat;
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (!cf || !m || ctx.window !== "combat.beforeRange" || cf.round !== 1) return [];
      if (ctx.seat !== controllerOf(entry, owner) || (cf.acting !== m.id && cf.opposing !== m.id)) return [];
      if (cf.usedThisCombat.includes(entry.card.id)) return [];
      return Array.from({ length: m.blood }, (_, i) => abilityOf(spec.name, entry, `ruins:${i + 1}`, `burn ${i + 1} blood for ${i + 1} maneuvers`, { x: String(i + 1) }));
    },
    useAbility(entry, owner, choice, ops) {
      const x = Number(choice.params["x"]);
      if (!owner.minion || !x) return;
      ops.markUsedThisCombat(entry.card.id);
      ops.emit({ type: "BloodBurned", minion: owner.minion, amount: x });
      for (let i = 0; i < x; i++) ops.grantManeuverCreditTo(owner.minion);
    },
  });
}

/** "If this vampire is burned, draw the top card from your crypt. If it is
 *  younger, put the Soul Gem on him or her and move him or her to your ready
 *  region with blood equal to capacity; otherwise, move that card to your
 *  uncontrolled region (and burn the Soul Gem)." */
function soulGem(spec: CardSpec): CardHandler {
  return extend(compileSpec(spec), {
    onBearerBurned(entry, info, ops) {
      const seat = info.controller;
      const top = getSeat(ops.state, seat).crypt[0];
      if (!top) return;
      ops.drawFromCrypt(seat);
      if (capacityOf(top) >= info.capacity) return;
      ops.moveUncontrolledToReady(seat, top.id);
      const born = findMinion(ops.state, top.id);
      if (!born) return;
      if (born.blood < capacityOf(born)) ops.emit({ type: "BloodGained", minion: born.id, amount: capacityOf(born) - born.blood });
      ops.emit({ type: "CardLeftZone", seat, cardId: entry.card.id, name: spec.name, zone: "ashHeap" });
      ops.putPermanentInPlay({ card: { id: entry.card.id, name: spec.name }, seat, attachTo: born.id, statics: { ...entry.statics }, tags: [...entry.tags] });
    },
  });
}

/** "When your predator or prey puts a minion in play in any phase except the
 *  unlock phase, that minion is locked. If that minion is a younger vampire, he
 *  or she burns 1 blood." */
function granMadre(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const greet = (entry: PermanentInPlay, owner: { seat: SeatId; minion: string | null }, id: string, ops: EngineOps) => {
    const minion = findMinion(ops.state, id);
    const turn = ops.state.frames[0];
    if (!minion || (turn?.kind === "turn" && turn.phase === "unlock")) return;
    const mine = entry.controller ?? owner.seat;
    if (minion.controller !== preyOf(ops.state, mine) && minion.controller !== predatorOf(ops.state, mine)) return;
    if (!minion.locked) ops.emit({ type: "MinionLocked", minion: id });
    const bearer = owner.minion ? findMinion(ops.state, owner.minion) : null;
    if (bearer && minion.kind === "vampire" && minion.blood > 0 && capacityOf(minion) < capacityOf(bearer)) {
      ops.emit({ type: "BloodBurned", minion: id, amount: 1 });
    }
  };
  return {
    ...base,
    onAnyEnterPlay(entry, owner, info, ops) {
      base.onAnyEnterPlay?.(entry, owner, info, ops);
      if (findMinion(ops.state, info.cardId)?.kind === "ally") greet(entry, owner, info.cardId, ops);
    },
    onVampireEnteredPlay(entry, owner, vampire, ops) {
      base.onVampireEnteredPlay?.(entry, owner, vampire, ops);
      greet(entry, owner, vampire.id, ops);
    },
  };
}

/** "While the bearer has Blood Sorcery he is considered to have it superior.
 *  Each time the bearer with Blood Sorcery commits diablerie, each other ready
 *  vampire you control gains 1 blood, and each one younger than the victim may
 *  receive a master Discipline card from your ash heap, hand, or library." */
function codex(isDiscipline: (name: string) => boolean): (spec: CardSpec) => CardHandler {
  return (spec) => {
    const base = compileSpec(spec);
    const sources = (state: GameState, seat: SeatId) => {
      const s = getSeat(state, seat);
      return [["library", s.library], ["hand", s.hand], ["ashHeap", s.ashHeap ?? []]] as const;
    };
    return {
      ...base,
      onDiablerie(entry, owner, info, ops) {
        base.onDiablerie?.(entry, owner, info, ops);
        const me = owner.minion ? findMinion(ops.state, owner.minion) : null;
        if (!me || info.diablerist !== me.id || disciplinesOf(me)["tha"] === undefined) return;
        const seat = me.controller;
        const victim = findMinion(ops.state, info.victim);
        const young: string[] = [];
        for (const m of getSeat(ops.state, seat).minions) {
          if (m.id === me.id || m.id === info.victim || m.kind !== "vampire" || !isReady(m)) continue;
          if (victim && capacityOf(m) < capacityOf(victim)) young.push(m.id);
          ops.emit({ type: "BloodGained", minion: m.id, amount: 1 });
        }
        // The last frame raised is asked first.
        for (const id of young.reverse()) {
          ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "teach", params: { to: id }, optional: true });
        }
      },
      choiceOptions(frame, state) {
        const to = findMinion(state, frame.params["to"]!);
        if (!to) return [];
        const out: LegalOption[] = [];
        const seen = new Set<string>();
        for (const [zone, pile] of sources(state, frame.seat)) {
          for (const c of pile) {
            if (!isDiscipline(c.name) || seen.has(`${zone}:${c.name}`)) continue;
            seen.add(`${zone}:${c.name}`);
            out.push({ id: `choice:${spec.name}:${frame.cardId}:teach:${c.id}`, kind: "answerChoice", label: `${spec.name}: ${to.name} receives ${c.name} (${zone})`, params: { card: c.id, zone } });
          }
        }
        return out;
      },
      applyChoice(frame, choice, ops) {
        const zone = choice.params["zone"] as "library" | "hand" | "ashHeap";
        ops.attachFromZone({ seat: frame.seat, cardId: choice.params["card"]!, zone, attachTo: frame.params["to"]! });
        if (zone === "library") ops.shuffleLibrary(frame.seat);
        if (zone === "hand") ops.drawUpToHandSize(frame.seat);
      },
    };
  };
}

/** "Vehicle. Each time you draw to replace a card this minion played as an
 *  acting minion, you may draw an additional card (discard afterward)." */
function learjet(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const offer = (entry: PermanentInPlay, owner: { seat: SeatId; minion: string | null }, ops: EngineOps) => {
    const seat = entry.controller ?? owner.seat;
    if (getSeat(ops.state, seat).library.length === 0) return;
    ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "extra", optional: true });
  };
  return {
    ...base,
    onBearerPlayedCard(entry, owner, info, ops) {
      base.onBearerPlayedCard?.(entry, owner, info, ops);
      if (owner.minion && ops.action()?.acting === owner.minion) offer(entry, owner, ops);
    },
    // An action card is played before its action exists, so it is caught
    // as the action it announces.
    onActionAnnounced(entry, owner, info, ops) {
      base.onActionAnnounced?.(entry, owner, info, ops);
      if (owner.minion && info.minion === owner.minion && ops.action()?.card) offer(entry, owner, ops);
    },
    choiceOptions(frame) {
      return [{ id: `choice:${spec.name}:${frame.cardId}:extra:draw`, kind: "answerChoice", label: `${spec.name}: draw an additional card (discard afterward)`, params: {} }];
    },
    applyChoice(frame, _choice, ops) {
      ops.drawCards(frame.seat, 1);
      ops.discardDownToHandSize(frame.seat, spec.name, frame.cardId);
    },
  };
}

/** "During your influence phase, this minion may equip with a non-location,
 *  non-unique equipment card from your hand (requirements and cost apply as
 *  normal). This is not an action." */
function pier13(specOfEquipment: (name: string) => CardSpec | null): (spec: CardSpec) => CardHandler {
  return (spec) => {
    const base = compileSpec(spec);
    return {
      ...base,
      abilityOptions(entry, owner, ctx) {
        const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
        const me = owner.minion ? findMinion(ctx.state, owner.minion) : null;
        const mine = entry.controller ?? owner.seat;
        if (ctx.window !== "turn.influence" || ctx.seat !== mine || ctx.turnSeat !== mine || !me || !isReady(me)) return out;
        const seat = getSeat(ctx.state, mine);
        for (const card of seat.hand) {
          const other = specOfEquipment(card.name);
          if (!other || other.unique || other.permanent?.tags?.includes("location") || !meetsRequirements(me, other)) continue;
          if (cannotBeEquipped(me, "equipment")) continue;
          const key = other.permanent?.exclusiveKey;
          if (key && me.attached.some((p) => p.tags.includes(key))) continue;
          if ((other.poolCost ?? 0) >= seat.pool || other.bloodCost > me.blood) continue;
          out.push({ id: `ability:${spec.name}:${entry.card.id}:fit:${card.id}`, kind: "useAbility", label: `${spec.name}: ${me.name} equips ${card.name}`, source: entry.card.id, params: { card: card.id } });
        }
        return out;
      },
      useAbility(entry, owner, choice, ops) {
        const card = choice.params["card"];
        if (!card || !owner.minion) return base.useAbility?.(entry, owner, choice, ops);
        ops.equipFromHand(entry.controller ?? owner.seat, card, owner.minion);
      },
    };
  };
}

/** "Strike: strength damage, only usable at close range. If the opposing
 *  vampire would go to torpor during the strike resolution step of this strike
 *  and the bearer remains ready, the bearer may burn this card to burn the
 *  opposing vampire instead. This is not considered diablerie." */
function garrote(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onStrikeResolved(entry, owner, info, ops) {
      base.onStrikeResolved?.(entry, owner, info, ops);
      if (info.striker === owner.minion && info.strike.weaponCard === entry.card.id) {
        const cf = ops.state.frames.find((f) => f.kind === "combat");
        if (cf?.kind === "combat") entry.chosen = `round:${cf.round}`;
      }
    },
    onOpposingGoingTorpor(entry, owner, victim, ops) {
      const cf = ops.state.frames.find((f) => f.kind === "combat");
      const me = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (cf?.kind !== "combat" || !me || !isReady(me) || entry.chosen !== `round:${cf.round}`) return false;
      delete entry.chosen;
      ops.raiseChoice({ seat: entry.controller ?? owner.seat, cardName: spec.name, cardId: entry.card.id, key: "wire", params: { victim }, optional: false });
      return true;
    },
    onCombatEnded(entry, owner, info, ops) {
      base.onCombatEnded?.(entry, owner, info, ops);
      delete entry.chosen;
    },
    choiceOptions(frame, state) {
      const v = findMinion(state, frame.params["victim"]!);
      const name = v?.name ?? "the opposing vampire";
      return [
        { id: `choice:${spec.name}:${frame.cardId}:wire:burn`, kind: "answerChoice", label: `${spec.name}: burn ${name} instead`, params: { do: "burn" } },
        { id: `choice:${spec.name}:${frame.cardId}:wire:spare`, kind: "answerChoice", label: `${spec.name}: let ${name} go to torpor`, params: { do: "spare" } },
      ];
    },
    applyChoice(frame, choice, ops) {
      const victim = frame.params["victim"]!;
      if (choice.params["do"] === "burn") {
        ops.burnPermanent(frame.cardId);
        ops.burnMinion(victim);
      } else ops.sendToTorpor(victim);
    },
  };
}

type MonocleQuestion = {
  code: string;
  text: string;
  knowledge: "present" | "deck" | "future";
  truth?: (state: GameState, seat: SeatId) => boolean;
};

/** The menu is what a bot can ask and answer without interpreting prose.
 *  Between two humans the asker may type any question instead
 *  (`choiceFreeText`; docs/monocle-question-design.md). */
const MONOCLE_QUESTIONS: MonocleQuestion[] = [
  { code: "pool", text: "Is your pool greater than 0?", knowledge: "present",
    truth: (state, seat) => getSeat(state, seat).pool > 0 },
  { code: "ready", text: "Do you control at least one ready minion?", knowledge: "present",
    truth: (state, seat) => getSeat(state, seat).minions.some(isReady) },
  { code: "hand", text: "Do you have at least one card in your hand?", knowledge: "present",
    truth: (state, seat) => getSeat(state, seat).hand.length > 0 },
  { code: "poolAndHand", text: "Is your pool greater than 0 AND do you have at least one card in your hand?", knowledge: "present",
    truth: (state, seat) => getSeat(state, seat).pool > 0 && getSeat(state, seat).hand.length > 0 },
  { code: "deckMaster", text: "Does your library contain at least one master card, to the best of your knowledge?", knowledge: "deck" },
  { code: "futureBleed", text: "Do you currently intend to bleed during your next minion phase? (This answer is not binding.)", knowledge: "future" },
];

const MONOCLE_OWN_QUESTION_MAX = 200;

function monocleOfClarity(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  /** A typed question cannot be checked by the engine, so it is treated like
   *  the unverifiable ones: both answers, honesty left to the player. */
  const asked = (frame: ChoiceFrame): MonocleQuestion => {
    const text = frame.params["text"];
    if (text !== undefined) return { code: "own", text, knowledge: "deck" };
    const code = frame.params["question"];
    return MONOCLE_QUESTIONS.find((q) => q.code === code) ?? MONOCLE_QUESTIONS[0]!;
  };
  const answer = (frame: Parameters<NonNullable<CardHandler["choiceOptions"]>>[0], q: MonocleQuestion, value: "yes" | "no"): LegalOption => ({
    id: `choice:${spec.name}:${frame.cardId}:answer:${value}`,
    kind: "answerChoice",
    label: q.code === "own"
      ? `${frame.params["asker"]} asks: “${q.text}” — ${value.toUpperCase()} (answer truthfully; the game cannot check)`
      : `${q.text} — ${value.toUpperCase()}`,
    params: { answer: value },
  });
  return extend(base, {
    abilityOptions(entry, owner, ctx) {
      const bearer = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      const controller = controllerOf(entry, owner);
      if (ctx.window !== "turn.unlock" || ctx.turnSeat !== controller || ctx.seat !== controller ||
          entry.usedThisPhase || !bearer || !isReady(bearer)) return [];
      return ctx.state.seats.filter((s) => !s.ousted).map((s) => ({
        id: `ability:${spec.name}:${entry.card.id}:ask:${s.id}`,
        kind: "useAbility" as const,
        label: `${spec.name}: ask ${s.id} a yes/no question`,
        source: entry.card.id,
        params: { target: s.id },
      }));
    },
    useAbility(entry, owner, choice, ops) {
      entry.usedThisPhase = true;
      ops.raiseChoice({
        seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id,
        key: "question", params: { target: choice.params["target"]! }, optional: false,
      });
    },
    choiceOptions(frame, state, registry) {
      if (frame.key === "question") {
        return MONOCLE_QUESTIONS.map((q) => ({
          id: `choice:${spec.name}:${frame.cardId}:question:${q.code}`,
          kind: "answerChoice" as const,
          label: q.text,
          params: { question: q.code },
        }));
      }
      if (frame.key === "answer") {
        const q = asked(frame);
        if (q.knowledge !== "present") return [answer(frame, q, "yes"), answer(frame, q, "no")];
        return [answer(frame, q, q.truth!(state, frame.seat) ? "yes" : "no")];
      }
      return base.choiceOptions?.(frame, state, registry) ?? [];
    },
    choiceFreeText(frame) {
      if (frame.key !== "question") return null;
      return {
        id: `choice:${spec.name}:${frame.cardId}:question:own`,
        label: `Or type your own yes/no question about the game for ${frame.params["target"]!}:`,
        maxLength: MONOCLE_OWN_QUESTION_MAX,
        reader: frame.params["target"]!,
        params: { question: "own" },
      };
    },
    applyChoice(frame, choice, ops) {
      if (frame.key === "question") {
        const text = choice.params["text"];
        ops.raiseChoice({
          seat: frame.params["target"]!, cardName: spec.name, cardId: frame.cardId,
          key: "answer", params: { asker: frame.seat, question: choice.params["question"]!, ...(text === undefined ? {} : { text }) },
          optional: false,
        });
        return;
      }
      if (frame.key === "answer") {
        const q = asked(frame);
        ops.emit({
          type: "MonocleAnswered", cardId: frame.cardId,
          asker: frame.params["asker"]! as SeatId, answerer: frame.seat,
          question: q.text, answer: choice.params["answer"] === "no" ? "no" : "yes",
        });
        return;
      }
      base.applyChoice?.(frame, choice, ops);
    },
  });
}

export function equipmentHandlers(
  specByName: (name: string) => CardSpec,
  requiresDiscipline: (name: string) => boolean,
  isDiscipline: (name: string) => boolean,
  specOfEquipment: (name: string) => CardSpec | null,
): CardHandler[] {
  const builders: Array<[string, (spec: CardSpec) => CardHandler]> = [
    ["Incriminating Videotape", incriminatingVideotape],
    ["Ritual Goblet", ritualGoblet],
    ["Winchester Mansion", winchesterMansion],
    ["The Textbook Damnation", textbookDamnation],
    ["Cooler", cooler],
    ["Journal of Hrorsh", journalOfHrorsh],
    ["Dagger", dagger],
    ["Weirding Stone", weirdingStone],
    ["Reliquary: Biague", reliquaryBiague(requiresDiscipline)],
    ["Reliquary: Shango Remains", reliquaryShango],
    ["Nkishi", nkishi],
    ["Baleful Doll", balefulDoll],
    ["Ruins of Villers Abbey, Belgium", villersAbbey],
    ["Soul Gem of Etrius", soulGem],
    ["Gran Madre di Dio, Italy", granMadre],
    ["Codex of the Damned", codex(isDiscipline)],
    ["Learjet", learjet],
    ["Pier 13, Port of Baltimore", pier13(specOfEquipment)],
    ["Garrote", garrote],
    ["Monocle of Clarity", monocleOfClarity],
  ];
  return builders.map(([name, build]) => build(specByName(name)));
}
