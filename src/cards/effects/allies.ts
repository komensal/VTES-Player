/**
 * Allies whose text no `CardSpec` clause expresses. Each is
 * `compileSpec(spec)` plus its own hooks.
 */

import type { CardHandler, EngineOps, GameState, LegalOption, MinionState, PermanentInPlay, SeatId } from "../../engine/index.ts";
import { capacityOf, disciplinesOf, findMinion, getSeat, isInfernal, isReady, predatorOf, untargetableBy } from "../../engine/index.ts";
import { compileSpec } from "./compile.ts";
import type { CardSpec } from "./spec.ts";

type Owner = { seat: SeatId; minion: string | null };

const controllerOf = (entry: PermanentInPlay, owner: Owner): SeatId => entry.controller ?? owner.seat;

function ability(name: string, entry: PermanentInPlay, key: string, label: string, params: Record<string, string> = {}): LegalOption {
  return { id: `ability:${name}:${entry.card.id}:${key}`, kind: "useAbility", label: `${name}: ${label}`, source: entry.card.id, params: { do: key.split(":")[0]!, ...params } };
}

function answer(name: string, cardId: string, key: string, suffix: string, label: string, params: Record<string, string> = {}): LegalOption {
  return { id: `choice:${name}:${cardId}:${key}:${suffix}`, kind: "answerChoice", label, params };
}

const stamp = (state: GameState): string => {
  const t = state.frames[0];
  return t?.kind === "turn" ? `${t.turnNumber}:${t.seat}` : "";
};

/** Hands the minion that carries this card to its controller's predator. */
function passToPredator(entry: PermanentInPlay, owner: Owner, ops: EngineOps): void {
  const from = controllerOf(entry, owner);
  const to = predatorOf(ops.state, from);
  if (!owner.minion || to === from) return;
  ops.emit({ type: "ControlChanged", target: "minion", id: owner.minion, from, to });
}

/** "Any vampire blocking Caiaphas is burned after the combat (if any). If he
 *  is unlocked at the start of your turn, your predator takes control." */
function caiaphas(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onActionResolved(entry, owner, info, ops) {
      base.onActionResolved?.(entry, owner, info, ops);
      if (info.acting !== owner.minion) return;
      const blocker = ops.action()?.blockedBy;
      if (blocker && findMinion(ops.state, blocker)?.kind === "vampire") ops.burnMinion(blocker);
    },
    onBeforeUnlockSweep(entry, owner, turnSeat, ops) {
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (m && !m.locked && turnSeat === controllerOf(entry, owner)) passToPredator(entry, owner, ops);
    },
  };
}

/** "During your unlock phase, any Methuselah who controls a ready Ishtarri may
 *  look at your hand. During your discard phase, your predator takes control
 *  of the Informant." */
function informant(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    abilityAnySeat: true,
    abilityOptions(entry, owner, ctx) {
      const mine = controllerOf(entry, owner);
      if (ctx.window !== "turn.unlock" || ctx.turnSeat !== mine || ctx.seat === mine || entry.chosen === `${stamp(ctx.state)}:${ctx.seat}`) return [];
      if (!getSeat(ctx.state, ctx.seat).minions.some((m) => isReady(m) && m.clan === "Ishtarri")) return [];
      return [ability(spec.name, entry, `peek:${ctx.seat}`, `look at ${mine}'s hand`, { of: mine, by: ctx.seat })];
    },
    useAbility(entry, _owner, choice, ops) {
      const by = choice.params["by"]!;
      entry.chosen = `${stamp(ops.state)}:${by}`;
      ops.emit({ type: "CardsRevealed", to: by, cards: getSeat(ops.state, choice.params["of"]!).hand.map((c) => c.id) });
    },
    onDiscardPhase(entry, owner, turnSeat, ops) {
      if (turnSeat === controllerOf(entry, owner)) passToPredator(entry, owner, ops);
    },
  };
}

/** "When a minion you control successfully bleeds, you may look at the top
 *  card of the library of the Methuselah being bled, and you may lock the
 *  Courier to discard that card." */
function courier(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onBleedSuccess(entry, owner, info, ops) {
      base.onBleedSuccess?.(entry, owner, info, ops);
      const seat = controllerOf(entry, owner);
      const top = getSeat(ops.state, info.target).library[0];
      if (info.actingSeat !== seat || !top) return;
      ops.emit({ type: "CardsRevealed", to: seat, cards: [top.id] });
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (m && !m.locked) {
        ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "courier", params: { of: info.target, card: top.id, name: top.name }, optional: true });
      }
    },
    choiceOptions(frame) {
      return [answer(spec.name, frame.cardId, "courier", "discard", `${spec.name}: lock to discard ${frame.params["name"]}`)];
    },
    applyChoice(frame, _choice, ops) {
      const holder = ops.state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === frame.cardId));
      const of = frame.params["of"]!;
      if (!holder || holder.locked || getSeat(ops.state, of).library[0]?.id !== frame.params["card"]) return;
      ops.emit({ type: "MinionLocked", minion: holder.id });
      ops.emit({ type: "LibraryTopBurned", seat: of, cardId: frame.params["card"]!, name: frame.params["name"]! });
    },
  };
}

/** "If Deviki is ready during your master phase, you can lock her to search
 *  your library and/or ash heap for a master Discipline card and put it on a
 *  ready Assamite you control." */
function deviki(specByName: (name: string) => CardSpec, isDiscipline: (name: string) => boolean): (spec: CardSpec) => CardHandler {
  return (spec) => {
    const base = compileSpec(spec);
    return {
      ...base,
      abilityOptions(entry, owner, ctx) {
        const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
        const mine = controllerOf(entry, owner);
        if (ctx.window !== "turn.master" || ctx.seat !== ctx.turnSeat || ctx.seat !== mine || !m || !isReady(m) || m.locked) return [];
        const seat = getSeat(ctx.state, mine);
        const targets = seat.minions.filter((x) => x.kind === "vampire" && isReady(x) && x.clan === "Banu Haqim");
        const out: LegalOption[] = [];
        const seen = new Set<string>();
        for (const [zone, pile] of [["library", seat.library], ["ashHeap", seat.ashHeap ?? []]] as const) {
          for (const c of pile) {
            if (!isDiscipline(c.name) || seen.has(`${zone}:${c.name}`)) continue;
            seen.add(`${zone}:${c.name}`);
            for (const t of targets) out.push(ability(spec.name, entry, `fetch:${c.id}:${t.id}`, `put ${c.name} (${zone === "library" ? "library" : "ash heap"}) on ${t.name}`, { card: c.id, name: c.name, zone, target: t.id }));
          }
        }
        return out;
      },
      useAbility(entry, owner, choice, ops) {
        const { card, name, zone, target } = choice.params as { card: string; name: string; zone: "library" | "ashHeap"; target: string };
        if (!owner.minion) return;
        const seat = controllerOf(entry, owner);
        const perm = specByName(name).permanent;
        ops.emit({ type: "MinionLocked", minion: owner.minion });
        ops.emit({ type: "CardLeftZone", seat, cardId: card, name, zone });
        ops.putPermanentInPlay({ card: { id: card, name }, seat, attachTo: target, statics: { ...(perm?.statics ?? {}) }, tags: [...(perm?.tags ?? [])] });
        if (zone === "library") ops.shuffleLibrary(seat);
      },
    };
  };
}

/** "During your unlock phase, if Grey has only 1 life, any ready anarch may
 *  burn a blood to add 1 life to him." */
function greyThorne(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    abilityAnySeat: true,
    abilityOptions(entry, owner, ctx) {
      const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (ctx.window !== "turn.unlock" || ctx.turnSeat !== controllerOf(entry, owner) || !m || m.blood !== 1) return out;
      return [...out, ...getSeat(ctx.state, ctx.seat).minions
        .filter((v) => v.kind === "vampire" && isReady(v) && v.sect === "anarch" && v.blood > 0)
        .map((v) => ability(spec.name, entry, `tend:${v.id}`, `${v.name} burns 1 blood: +1 life`, { from: v.id }))];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "tend" || !owner.minion) return base.useAbility?.(entry, owner, choice, ops);
      ops.emit({ type: "BloodBurned", minion: choice.params["from"]!, amount: 1 });
      ops.emit({ type: "BloodGained", minion: owner.minion, amount: 1 });
    },
  };
}

/** "If Valerie is in combat with a vampire, you can burn 1 pool once each round
 *  to make her immune to all non-aggravated damage from a strike or damaging
 *  effect. Once each turn after combat involving Valerie ends, she can unlock
 *  if the opposing vampire is not ready." */
function valerie(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const roundKey = (round: number) => `valerie:${round}`;
  return {
    ...base,
    abilityOptions(entry, owner, ctx) {
      const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
      const cf = ctx.combat;
      if (!cf || ctx.window !== "combat.damageResolution" || ctx.seat !== controllerOf(entry, owner)) return out;
      const pd = cf.pendingDamage[0];
      if (!pd || pd.minion !== owner.minion || pd.aggravated || pd.unpreventable) return out;
      const foe = findMinion(ctx.state, cf.acting === owner.minion ? cf.opposing : cf.acting);
      if (foe?.kind !== "vampire" || getSeat(ctx.state, ctx.seat).pool < 2 || entry.chosen === roundKey(cf.round)) return out;
      return [...out, ability(spec.name, entry, "ward", "burn 1 pool: immune to this damage")];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "ward" || !owner.minion) return base.useAbility?.(entry, owner, choice, ops);
      const cf = ops.state.frames.find((f) => f.kind === "combat");
      if (cf?.kind !== "combat") return;
      entry.chosen = roundKey(cf.round);
      ops.emit({ type: "PoolBurned", seat: controllerOf(entry, owner), amount: 1 });
      ops.preventDamageFor(owner.minion, cf.pendingDamage[0]?.amount ?? 0);
    },
    onCombatEnded(entry, owner, info, ops) {
      base.onCombatEnded?.(entry, owner, info, ops);
      delete entry.chosen;
      const me = owner.minion;
      if (!me || (info.acting !== me && info.opposing !== me)) return;
      const foe = findMinion(ops.state, info.acting === me ? info.opposing : info.acting);
      const mine = findMinion(ops.state, me);
      if (!mine?.locked || entry.usedThisTurn || (foe && (foe.kind !== "vampire" || isReady(foe)))) return;
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "rise", optional: true });
    },
    choiceOptions(frame) {
      return [answer(spec.name, frame.cardId, "rise", "unlock", `${spec.name}: unlock`)];
    },
    applyChoice(frame, _choice, ops) {
      const holder = ops.state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === frame.cardId));
      const entry = holder?.attached.find((p) => p.card.id === frame.cardId);
      if (!holder?.locked || !entry) return;
      entry.usedThisTurn = true;
      ops.emit({ type: "MinionUnlocked", minion: holder.id });
    },
  };
}

/** "Strike: hand strike at +1 damage, aggravated; burn him at the end of combat
 *  if this strike has resolved." */
function escapedPatient(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onStrikeResolved(entry, owner, info, ops) {
      base.onStrikeResolved?.(entry, owner, info, ops);
      if (info.strike.weaponCard === entry.card.id) entry.chosen = "struck";
    },
    onCombatEnded(entry, owner, info, ops) {
      base.onCombatEnded?.(entry, owner, info, ops);
      if (entry.chosen === "struck" && owner.minion && findMinion(ops.state, owner.minion)) ops.burnMinion(owner.minion);
    },
  };
}

/** "This vampire gets +1 capacity. During their master phase, they can choose a
 *  Discipline they have at inferior and get +1 level of the chosen Discipline
 *  until their next master phase." The boost sits on the vampire and outlasts
 *  the retainer [LSJ 19970224]. */
function vitaeSlave(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    abilityOptions(entry, owner, ctx) {
      const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      const mine = controllerOf(entry, owner);
      if (ctx.window !== "turn.master" || ctx.seat !== ctx.turnSeat || ctx.seat !== mine) return out;
      if (!m || !isReady(m) || m.disciplineBoostUntilMaster) return out;
      return [...out, ...Object.entries(disciplinesOf(m))
        .filter(([, level]) => level === "basic")
        .map(([d]) => ability(spec.name, entry, `boost:${d}`, `+1 level of ${d} until your next master phase`, { discipline: d }))];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "boost") return base.useAbility?.(entry, owner, choice, ops);
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (m) m.disciplineBoostUntilMaster = { seat: controllerOf(entry, owner), discipline: choice.params["discipline"]! };
    },
  };
}

/** "During strike resolution, if the range is close, this retainer burns a
 *  weapon controlled by the opposing minion or inflicts 1 damage on the
 *  opposing minion." */
function duma(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const weapons = (state: GameState, minion: string) => findMinion(state, minion)?.attached.filter((p) => p.tags.includes("weapon")) ?? [];
  return {
    ...base,
    onRetainerStrikeResolution(entry, owner, victim, ops) {
      if (weapons(ops.state, victim).length === 0) return false;
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "maul", params: { victim }, optional: false });
      return true;
    },
    choiceOptions(frame, state) {
      const victim = frame.params["victim"]!;
      return [
        answer(spec.name, frame.cardId, "maul", "damage", `${spec.name}: 1 damage`, { do: "damage" }),
        ...weapons(state, victim).map((p) => answer(spec.name, frame.cardId, "maul", p.card.id, `${spec.name}: burn ${p.card.name}`, { do: "burn", card: p.card.id })),
      ];
    },
    applyChoice(frame, choice, ops) {
      if (choice.params["do"] === "burn") ops.burnPermanent(choice.params["card"]!);
      else ops.retainerDamage(frame.params["victim"]!, 1);
    },
  };
}

/** "During the initial strike resolution each round, the Ghoul Retainer
 *  inflicts 1 damage or may use a weapon not used by the employing minion
 *  (or another retainer) that round." The 1 damage is close range only
 *  [ANK 20210929]; a weapon keeps its own range.
 *  docs/ghoul-retainer-design.md */
function ghoul(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  type Wield = { card: string; action: string; target?: string; label: string };
  return {
    ...base,
    retainerHookAtLongRange: true,
    onRetainerStrikeResolution(entry, owner, victim, ops) {
      const bearer = owner.minion;
      if (!bearer) return false;
      const weapons = ops.retainerWeaponStrikes(bearer);
      if (weapons.length === 0) return false;
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "wield", params: { victim, bearer, weapons: JSON.stringify(weapons) }, optional: false });
      return true;
    },
    choiceOptions(frame, state) {
      const cf = state.frames.find((f) => f.kind === "combat");
      if (cf?.kind !== "combat") return [];
      const used = cf.retainerWeapons?.round === cf.round ? cf.retainerWeapons.cards : [];
      const weapons = (JSON.parse(frame.params["weapons"]!) as Wield[]).filter((w) => !used.includes(w.card));
      return [
        cf.range === "close"
          ? answer(spec.name, frame.cardId, "wield", "damage", `${spec.name}: 1 damage`, { do: "damage" })
          : answer(spec.name, frame.cardId, "wield", "nothing", `${spec.name}: do nothing`, { do: "nothing" }),
        ...weapons.map((w) => answer(spec.name, frame.cardId, "wield", `${w.card}:${w.action}${w.target ? `:${w.target}` : ""}`, `${spec.name}: ${w.label}`,
          { do: "weapon", card: w.card, action: w.action, ...(w.target ? { target: w.target } : {}) })),
      ];
    },
    applyChoice(frame, choice, ops) {
      if (choice.params["do"] === "damage") ops.retainerDamage(frame.params["victim"]!, 1);
      else if (choice.params["do"] === "weapon") ops.retainerUseWeapon(frame.params["bearer"]!, choice.params["card"]!, choice.params["action"]!, choice.params["target"]);
    },
  };
}

/** "During your unlock phase, if you control fewer copies of Emerald
 *  Legionnaire than ready unique Harbinger of Skulls, you can remove 7 cards
 *  in your ash heap from the game to move an Emerald Legionnaire from your ash
 *  heap to the ready region with 2 life." Usable only from a ready one
 *  [ANK 20180511-1]. */
function legionnaire(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const COST = 7;
  const fallen = (state: GameState, seat: SeatId) => (getSeat(state, seat).ashHeap ?? []).find((c) => c.name === spec.name);
  const room = (state: GameState, seat: SeatId): boolean => {
    const minions = getSeat(state, seat).minions;
    const copies = minions.filter((m) => m.name === spec.name).length;
    const lords = minions.filter((m) => m.kind === "vampire" && isReady(m) && !m.nonUnique && m.clan === "Harbinger of Skulls").length;
    return copies < lords;
  };
  const raise = (cardId: string, seat: SeatId, raised: string, left: number, ops: EngineOps) =>
    ops.raiseChoice({ seat, cardName: spec.name, cardId, key: "bury", params: { raised, left: String(left) }, optional: false });
  return {
    ...base,
    abilityOptions(entry, owner, ctx) {
      const out = base.abilityOptions?.(entry, owner, ctx) ?? [];
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      const mine = controllerOf(entry, owner);
      if (ctx.window !== "turn.unlock" || ctx.seat !== mine || ctx.turnSeat !== mine || !m || !isReady(m)) return out;
      const body = fallen(ctx.state, mine);
      if (!body || (getSeat(ctx.state, mine).ashHeap ?? []).length < COST + 1 || !room(ctx.state, mine)) return out;
      return [...out, ability(spec.name, entry, "muster", "remove 7 ash heap cards to return an Emerald Legionnaire", { raised: body.id })];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "muster") return base.useAbility?.(entry, owner, choice, ops);
      raise(entry.card.id, controllerOf(entry, owner), choice.params["raised"]!, COST, ops);
    },
    choiceOptions(frame, state) {
      return (getSeat(state, frame.seat).ashHeap ?? [])
        .filter((c) => c.id !== frame.params["raised"])
        .map((c) => answer(spec.name, frame.cardId, "bury", c.id, `${spec.name}: remove ${c.name} (${frame.params["left"]} left)`, { card: c.id }));
    },
    applyChoice(frame, choice, ops) {
      const card = (getSeat(ops.state, frame.seat).ashHeap ?? []).find((c) => c.id === choice.params["card"]);
      if (!card) return;
      ops.emit({ type: "CardLeftZone", seat: frame.seat, cardId: card.id, name: card.name, zone: "ashHeap" });
      const left = Number(frame.params["left"]) - 1;
      if (left > 0) raise(frame.cardId, frame.seat, frame.params["raised"]!, left, ops);
      else ops.returnAllyFromAshHeap(frame.seat, frame.params["raised"]!);
    },
  };
}

/** "After Bima enters play, put a master Discipline card from your hand on it
 *  or burn Bima. Bima can play cards requiring the basic level of that
 *  Discipline as a vampire." The card is not played, and the hand refills. */
function bima(specByName: (name: string) => CardSpec, isDiscipline: (name: string) => boolean): (spec: CardSpec) => CardHandler {
  return (spec) => {
    const base = compileSpec(spec);
    const bearerOf = (state: GameState, cardId: string) => state.seats.flatMap((s) => s.minions).find((m) => m.id === cardId);
    const held = (state: GameState, seat: SeatId) => getSeat(state, seat).hand.filter((c) => isDiscipline(c.name));
    return {
      ...base,
      onEnterPlay(entry, owner, ops) {
        base.onEnterPlay?.(entry, owner, ops);
        if (!owner.minion) return;
        const seat = controllerOf(entry, owner);
        if (held(ops.state, seat).length === 0) return ops.burnMinion(owner.minion);
        ops.raiseChoice({ seat, cardName: spec.name, cardId: entry.card.id, key: "teach", optional: false });
      },
      choiceOptions(frame, state) {
        return [
          ...held(state, frame.seat).map((c) => answer(spec.name, frame.cardId, "teach", c.id, `${spec.name}: put ${c.name} on him`, { card: c.id })),
          answer(spec.name, frame.cardId, "teach", "burn", `${spec.name}: burn him`, {}),
        ];
      },
      applyChoice(frame, choice, ops) {
        const me = bearerOf(ops.state, frame.cardId);
        if (!me) return;
        const card = held(ops.state, frame.seat).find((c) => c.id === choice.params["card"]);
        if (!card) return ops.burnMinion(me.id);
        const perm = specByName(card.name).permanent;
        const boost = perm?.statics.disciplineBoost;
        ops.emit({ type: "CardLeftZone", seat: frame.seat, cardId: card.id, name: card.name, zone: "hand" });
        ops.putPermanentInPlay({ card, seat: frame.seat, attachTo: me.id, statics: boost ? { disciplineBoost: boost } : {}, tags: [...(perm?.tags ?? [])] });
        ops.drawUpToHandSize(frame.seat);
      },
    };
  };
}

/** "Remove it from the game if you control no infernal vampires, or after it
 *  performs a successful action." */
function servitor(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onActionResolved(entry, owner, info, ops) {
      base.onActionResolved?.(entry, owner, info, ops);
      if (info.success && info.acting === owner.minion && findMinion(ops.state, info.acting)) ops.removeMinionFromGame(info.acting);
    },
    onStateCheck(entry, owner, ops) {
      if (!owner.minion || !findMinion(ops.state, owner.minion)) return false;
      const seat = controllerOf(entry, owner);
      if (getSeat(ops.state, seat).minions.some((m) => m.kind === "vampire" && isInfernal(m))) return false;
      ops.removeMinionFromGame(owner.minion);
      return true;
    },
  };
}

/** "Burn Nocturn during your unlock phase." Superior: the recruiter may
 *  perform the recruit again this turn, 1 blood dearer (cumulative). */
function nocturn(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      const af = ops.action();
      if (!entry.statics.repeatableRecruit || !af || af.card?.instance.id !== entry.card.id) return;
      const recruiter = findMinion(ops.state, af.acting);
      if (!recruiter) return;
      recruiter.playedSinceUnlock = recruiter.playedSinceUnlock.filter((n) => n !== spec.name);
      recruiter.cardSurcharge = { ...(recruiter.cardSurcharge ?? {}), [spec.name]: (recruiter.cardSurcharge?.[spec.name] ?? 0) + 1 };
    },
    onControllerUnlock(entry, owner, ops) {
      base.onControllerUnlock?.(entry, owner, ops);
      if (owner.minion && findMinion(ops.state, owner.minion)) ops.burnMinion(owner.minion);
    },
  };
}

/** "Puppeteer can take control of an ally or a vampire with capacity 4 or less
 *  until the end of your turn as a (D) action." */
function puppeteer(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const fits = (m: MinionState) => m.kind === "ally" || capacityOf(m) <= 4;
  return {
    ...base,
    actionOptions(entry, owner, ctx) {
      const out = base.actionOptions?.(entry, owner, ctx) ?? [];
      const me = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      const mine = controllerOf(entry, owner);
      if (ctx.window !== "turn.minion" || ctx.seat !== mine || !me || !isReady(me) || me.locked || me.cannotActThisTurn) return out;
      for (const s of ctx.state.seats) {
        if (s.id === mine || s.ousted) continue;
        for (const t of s.minions) {
          if (!fits(t) || untargetableBy(t, mine, me)) continue;
          out.push({ id: `act:${spec.name}:${entry.card.id}:${t.id}`, kind: "useEntryAction", label: `${me.name}: take control of ${t.name} until the end of your turn`, source: entry.card.id, minion: me.id, actionKey: "puppet", params: { target: t.id } });
        }
      }
      return out;
    },
    useActionOption(entry, _owner, choice, ops) {
      ops.announceEntryAction(entry, choice.minion, { targetMinion: choice.params["target"]!, effect: { key: "puppet" } });
    },
    resolveGrantedAction(_entry, af, ops) {
      const t = af.targetMinion ? findMinion(ops.state, af.targetMinion) : null;
      if (t && fits(t) && t.controller !== af.actingSeat) ops.borrowMinion(t.id, af.actingSeat, "endOfTurn");
    },
  };
}

/** "Put X pathos counters on this corpse when it enters play. During your
 *  unlock phase, burn 1 pathos counter. Remove the corpse from the game if it
 *  has no pathos counters." Superior: 2 more. Entering play any other way, X
 *  is zero [LSJ 20071015]. */
function corpse(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const expire = (entry: PermanentInPlay, minion: string, ops: EngineOps) => {
    if ((entry.counters ?? 0) <= 0 && findMinion(ops.state, minion)) ops.removeMinionFromGame(minion);
  };
  return {
    ...base,
    onEnterPlay(entry, owner, ops) {
      base.onEnterPlay?.(entry, owner, ops);
      if (!owner.minion) return;
      const card = ops.action()?.card;
      const played = card?.instance.id === entry.card.id ? card : null;
      const counters = played ? Number(played.params["variant"]?.slice(1) ?? 0) + (played.mode === "superior" ? 2 : 0) : 0;
      if (counters > 0) ops.addCounters(entry.card.id, counters);
      else expire(entry, owner.minion, ops);
    },
    onControllerUnlock(entry, owner, ops) {
      base.onControllerUnlock?.(entry, owner, ops);
      if (!owner.minion) return;
      if ((entry.counters ?? 0) > 0) ops.removeCounters(entry.card.id, 1);
      expire(entry, owner.minion, ops);
    },
  };
}

export function allyHandlers(specByName: (name: string) => CardSpec, isDiscipline: (name: string) => boolean): CardHandler[] {
  const builders: Array<[string, (spec: CardSpec) => CardHandler]> = [
    ["Escaped Mental Patient", escapedPatient],
    ["Bima", bima(specByName, isDiscipline)],
    ["Infernal Servitor", servitor],
    ["Nocturn", nocturn],
    ["Puppeteer", puppeteer],
    ["Reanimated Corpse", corpse],
    ["Camarilla Vitae Slave", vitaeSlave],
    ["Duma Rafiki", duma],
    ["Ghoul Retainer", ghoul],
    ["Emerald Legionnaire", legionnaire],
    ["Caiaphas Smith", caiaphas],
    ["Informant", informant],
    ["Courier", courier],
    ["Deviki Prasanta", deviki(specByName, isDiscipline)],
    ["Grey Thorne", greyThorne],
    ["Valerie Diaz, Antigen Commander", valerie],
  ];
  return builders.map(([name, build]) => build(specByName(name)));
}
