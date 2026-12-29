/**
 * Master cards whose text no `CardSpec` clause expresses. Each is
 * `compileSpec(spec)` — which keeps the cost, the requirement and the way the
 * card enters play — plus its own hooks.
 */

import type {
  CardHandler,
  CardInstanceId,
  EngineOps,
  GameState,
  LegalOption,
  MinionState,
  PermanentInPlay,
  PlayContext,
  SeatId,
} from "../../engine/index.ts";
import {
  cannotBeEquipped,
  capacityOf,
  disciplinesOf,
  findMinion,
  getSeat,
  isReady,
  playOptionId,
  preyOf,
  vampireCircle,
} from "../../engine/index.ts";
import { attachTargets, compileSpec } from "./compile.ts";
import type { CardSpec } from "./spec.ts";

type Owner = { seat: SeatId; minion: string | null };

function standing(state: GameState): SeatId[] {
  return state.seats.filter((s) => !s.ousted).map((s) => s.id);
}

/** Who controls a card in play: written down when it differs from where it sits. */
const controllerOf = (entry: PermanentInPlay, owner: Owner): SeatId => entry.controller ?? owner.seat;

function ability(
  name: string,
  entry: PermanentInPlay,
  key: string,
  label: string,
  params: Record<string, string> = {},
): LegalOption {
  return {
    id: `ability:${name}:${entry.card.id}:${key}`,
    kind: "useAbility",
    label: `${name}: ${label}`,
    source: entry.card.id,
    params: { do: key.split(":")[0]!, ...params },
  };
}

function answerOption(
  name: string,
  cardId: CardInstanceId,
  key: string,
  suffix: string,
  label: string,
  params: Record<string, string> = {},
): LegalOption {
  return { id: `choice:${name}:${cardId}:${key}:${suffix}`, kind: "answerChoice", label, params };
}

/** "Choose a Methuselah and put this card in play under their control. The
 *  controller burns 1 pool each unlock phase. When a new Methuselah gets the
 *  Edge, the controller chooses who takes this card." */
function curseOfNitocris(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    options(card, ctx) {
      const [template] = base.options(card, ctx);
      if (!template || template.kind !== "playCard") return [];
      return standing(ctx.state).map((seat) => ({
        ...template,
        id: playOptionId(spec.name, null, seat, card.id),
        label: `${spec.name}: under ${seat}'s control`,
        params: { chosen: seat },
      }));
    },
    resolve(play, ops) {
      const chosen = play.params["chosen"];
      if (!chosen || getSeat(ops.state, chosen).ousted) return base.resolve(play, ops);
      ops.putPermanentInPlay({
        card: play.card,
        seat: chosen,
        controller: chosen,
        attachTo: null,
        statics: {},
        tags: [spec.name],
      });
    },
    onControllerUnlock(entry, owner, ops) {
      ops.emit({ type: "PoolBurned", seat: controllerOf(entry, owner), amount: 1 });
    },
    onEdgeGained(entry, owner, _seat, ops) {
      ops.raiseChoice({
        seat: controllerOf(entry, owner),
        cardName: spec.name,
        cardId: entry.card.id,
        key: "curse",
        optional: false,
      });
    },
    choiceOptions(frame, state) {
      return standing(state).map((seat) =>
        answerOption(spec.name, frame.cardId, "curse", seat, `${spec.name}: ${seat} takes the card`, { to: seat }),
      );
    },
    applyChoice(frame, choice, ops) {
      const to = choice.params["to"];
      if (!to || to === frame.seat) return;
      // The card may have left play since the choice was raised: the Edge passed in the same resolution that
      // ousted its controller, whose cards then left the game (self-play pilot 2026-12-29). Nothing to move.
      const inPlay = ops.state.seats.some((s) => s.permanents.some((p) => p.card.id === frame.cardId) ||
        s.minions.some((m) => m.attached.some((p) => p.card.id === frame.cardId)));
      if (!inPlay) return;
      ops.emit({ type: "ControlChanged", target: "permanent", id: frame.cardId, from: frame.seat, to });
    },
  };
}

/** "Each time this vampire plays a card requiring Vicissitude, add a poison
 *  counter; more counters than capacity burns the vampire at the end of the
 *  current action or combat." */
function vicissitudePoisoning(requires: (name: string) => string[]): (spec: CardSpec) => CardHandler {
  return (spec) => {
    const settle = (entry: PermanentInPlay, owner: Owner, ops: EngineOps): void => {
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (m && (entry.counters ?? 0) > capacityOf(m)) ops.burnMinion(m.id);
    };
    return {
      ...compileSpec(spec),
      onBearerPlayedCard(entry, _owner, info, ops) {
        const needs = requires(info.name);
        if (info.discipline === "vic" || (needs.length === 1 && needs[0] === "vic")) {
          ops.addCounters(entry.card.id, 1);
        }
      },
      onActionResolved(entry, owner, _info, ops) {
        settle(entry, owner, ops);
      },
      onCombatEnded(entry, owner, _info, ops) {
        settle(entry, owner, ops);
      },
    };
  };
}

/** "Each time the Malkavian takes an action, flip a coin; on tails the action
 *  fails, the controller burns 1 pool and the Malkavian is locked." */
function alternatePersonality(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    onActionAnnounced(_entry, owner, info, ops) {
      if (owner.minion === null || info.minion !== owner.minion) return;
      const tails = ops.randomIndex(2) === 0;
      ops.emit({ type: "CoinFlipped", minion: owner.minion, tails });
      if (!tails) return;
      const m = findMinion(ops.state, owner.minion);
      if (!m) return;
      ops.emit({ type: "PoolBurned", seat: m.controller, amount: 1 });
      if (!m.locked) ops.emit({ type: "MinionLocked", minion: m.id });
      ops.failAction();
    },
  };
}

function tragicLoveAffair(spec: CardSpec): CardHandler {
  const others = (state: GameState, bearer: string) =>
    state.seats
      .filter((s) => !s.ousted)
      .flatMap((s) => s.minions)
      .filter((m) => m.id !== bearer && m.kind === "vampire" && m.clan === "Toreador" &&
        !m.attached.some((p) => p.card.name === spec.name));
  return {
    ...compileSpec(spec),
    onEnterPlay(_entry, owner, ops) {
      const m = owner.minion ? findMinion(ops.state, owner.minion) : null;
      if (m && !m.locked) ops.emit({ type: "MinionLocked", minion: m.id });
    },
    abilityAnySeat: true,
    abilityOptions(entry, owner, ctx) {
      const m = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (!m || ctx.seat !== ctx.turnSeat) return [];
      const out: LegalOption[] = [];
      const pool = getSeat(ctx.state, ctx.seat).pool;
      if (ctx.window === "turn.master" && ctx.seat === m.controller && pool >= 1) {
        for (const to of others(ctx.state, m.id)) {
          out.push(ability(spec.name, entry, `move:${to.id}`, `burn 1 pool to move it to ${to.name}`, { to: to.id }));
        }
      }
      if ((ctx.window === "turn.master" || ctx.window === "turn.unlock") && ctx.state.edge === ctx.seat) {
        out.push(ability(spec.name, entry, "burn", "burn the Edge to burn this card"));
      }
      return out;
    },
    useAbility(entry, owner, choice, ops) {
      const m = findMinion(ops.state, owner.minion ?? "") ??
        ops.state.seats.flatMap((s) => s.minions).find((x) => x.attached.some((p) => p.card.id === entry.card.id));
      if (!m) return;
      if (choice.params["do"] === "burn") {
        ops.burnEdge(owner.seat);
        ops.burnPermanent(entry.card.id);
        return;
      }
      const to = choice.params["to"] ?? "";
      if (!findMinion(ops.state, to)) return;
      ops.emit({ type: "PoolBurned", seat: m.controller, amount: 1 });
      ops.emit({ type: "EquipmentMoved", cardId: entry.card.id, from: m.id, to });
    },
  };
}

function steamTunnels(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    abilityOptions(entry, owner, ctx) {
      const me = controllerOf(entry, owner);
      if (entry.locked || ctx.window !== "turn.master" || ctx.seat !== me || ctx.turnSeat !== me) return [];
      return [ability(spec.name, entry, "look", "lock to look at the top three cards of your prey's library")];
    },
    useAbility(entry, owner, _choice, ops) {
      ops.emit({ type: "PermanentLocked", cardId: entry.card.id });
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "tunnels", optional: false });
    },
    choiceOptions(frame, state) {
      const seen = getSeat(state, preyOf(state, frame.seat)).library.slice(0, 3).map((c) => c.name);
      return [answerOption(spec.name, frame.cardId, "tunnels", "ok", `Top of your prey's library: ${seen.join(", ") || "empty"}`)];
    },
    applyChoice() {},
  };
}

function propheciesOfGehenna(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    abilityAnySeat: true,
    abilityOptions(entry, owner, ctx) {
      if (ctx.seat !== ctx.turnSeat) return [];
      const me = controllerOf(entry, owner);
      if (ctx.window === "turn.master" && ctx.seat === me && !entry.locked && preyOf(ctx.state, me) !== me) {
        return [ability(spec.name, entry, "look", "lock to look at your prey's hand; your prey takes this card")];
      }
      if (ctx.window === "turn.unlock") {
        return [ability(spec.name, entry, "reveal", "reveal your hand to everyone to burn this card")];
      }
      return [];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] === "reveal") {
        const mine = getSeat(ops.state, owner.seat).hand.map((c) => c.id);
        for (const to of standing(ops.state)) {
          if (to !== owner.seat) ops.emit({ type: "CardsRevealed", to, cards: mine });
        }
        ops.burnPermanent(entry.card.id);
        return;
      }
      const me = controllerOf(entry, owner);
      const prey = preyOf(ops.state, me);
      ops.emit({ type: "PermanentLocked", cardId: entry.card.id });
      ops.emit({ type: "CardsRevealed", to: me, cards: getSeat(ops.state, prey).hand.map((c) => c.id) });
      ops.emit({ type: "ControlChanged", target: "permanent", id: entry.card.id, from: me, to: prey });
    },
  };
}

function virolaxFacility(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    onMinionBurned(entry, owner, info, ops) {
      const me = controllerOf(entry, owner);
      if (!info.vampire || info.controller !== me || info.capacity <= 7) return;
      ops.raiseChoice({ seat: me, cardName: spec.name, cardId: entry.card.id, key: "virolax", optional: false });
      ops.burnPermanent(entry.card.id);
    },
    choiceOptions(frame, state) {
      const found = getSeat(state, frame.seat).crypt
        .filter((c) => capacityOf(c) < 5)
        .map((c) => answerOption(spec.name, frame.cardId, "virolax", c.id, `${spec.name}: ${c.name} enters with 1 blood`, { pick: c.id }));
      return found.length > 0 ? found : [answerOption(spec.name, frame.cardId, "virolax", "none", `${spec.name}: no vampire below capacity 5`)];
    },
    applyChoice(frame, choice, ops) {
      const pick = choice.params["pick"];
      if (pick && getSeat(ops.state, frame.seat).crypt.some((c) => c.id === pick)) {
        ops.emit({ type: "CryptCardSummoned", seat: frame.seat, minion: pick });
        ops.emit({ type: "UncontrolledBloodAdded", seat: frame.seat, minion: pick, amount: 1 });
        ops.moveUncontrolledToReady(frame.seat, pick);
        if (findMinion(ops.state, pick)) ops.emit({ type: "MinionBarredFromActing", minion: pick });
      }
      ops.emit({ type: "CryptShuffled", seat: frame.seat });
    },
  };
}

function mithraeum(spec: CardSpec): CardHandler {
  const mithras = (m: MinionState) => m.name.startsWith("Mithras");
  const member = (m: MinionState) => mithras(m) || m.attached.some((p) => p.card.name === "Mithraic Cultist");
  return {
    ...compileSpec(spec),
    abilityOptions(entry, owner, ctx: PlayContext) {
      const me = controllerOf(entry, owner);
      if (ctx.seat !== me || ctx.turnSeat !== me) return [];
      const seat = getSeat(ctx.state, me);
      if (ctx.window === "turn.influence") {
        if ((entry.phaseUses ?? 0) > 0 || seat.minions.some(mithras)) return [];
        return seat.crypt
          .filter(mithras)
          .map((c) => ability(spec.name, entry, `find:${c.id}`, `move ${c.name} from your crypt to your uncontrolled region`, { pick: c.id }));
      }
      if (ctx.window === "turn.unlock" && !entry.usedThisPhase) {
        return seat.minions
          .filter((m) => member(m) && m.blood < capacityOf(m))
          .map((m) => ability(spec.name, entry, `feed:${m.id}`, `1 blood to ${m.name}`, { minion: m.id }));
      }
      return [];
    },
    useAbility(entry, owner, choice, ops) {
      const me = controllerOf(entry, owner);
      if (choice.params["do"] === "find") {
        const pick = choice.params["pick"] ?? "";
        if (!getSeat(ops.state, me).crypt.some((c) => c.id === pick)) return;
        entry.phaseUses = (entry.phaseUses ?? 0) + 1;
        ops.emit({ type: "CryptCardSummoned", seat: me, minion: pick });
        ops.emit({ type: "CryptShuffled", seat: me });
        return;
      }
      const id = choice.params["minion"] ?? "";
      entry.usedThisPhase = true;
      const m = findMinion(ops.state, id);
      if (m && (isReady(m) || m.inTorpor)) ops.emit({ type: "BloodGained", minion: id, amount: 1 });
    },
  };
}

/** "When another Methuselah's minion is burned, you may lock this card to
 *  search for a Master: Discipline card; move 1 blood and that card to a ready
 *  vampire you control." A search that finds nothing still moves the blood. */
function pathOfDeathAndTheSoul(specByName: (name: string) => CardSpec, isDiscipline: (name: string) => boolean): (spec: CardSpec) => CardHandler {
  const ZONES = ["library", "hand", "ashHeap"] as const;
  return (spec) => ({
    ...compileSpec(spec),
    onMinionBurned(entry, owner, info, ops) {
      const me = controllerOf(entry, owner);
      if (entry.locked || info.controller === me) return;
      if (!getSeat(ops.state, me).minions.some((m) => m.kind === "vampire" && isReady(m))) return;
      ops.raiseChoice({ seat: me, cardName: spec.name, cardId: entry.card.id, key: "soul", optional: false });
    },
    choiceOptions(frame, state) {
      const seat = getSeat(state, frame.seat);
      const vampires = seat.minions.filter((m) => m.kind === "vampire" && isReady(m));
      const out = [answerOption(spec.name, frame.cardId, "soul", "no", `${spec.name}: do not lock it`)];
      for (const m of vampires) {
        out.push(answerOption(spec.name, frame.cardId, "soul", `blood:${m.id}`, `${spec.name}: 1 blood to ${m.name}`, { minion: m.id }));
        const seen = new Set<string>();
        for (const zone of ZONES) {
          for (const card of seat[zone] ?? []) {
            if (!isDiscipline(card.name) || seen.has(`${zone}:${card.name}`)) continue;
            // The card's own attach filter (superior already held, a Laibon
            // or Protean requirement, …) decides whether it can go here.
            if (!attachTargets(state, frame.seat, specByName(card.name)).some((t) => t.id === m.id)) continue;
            seen.add(`${zone}:${card.name}`);
            out.push(answerOption(spec.name, frame.cardId, "soul", `${zone}:${card.id}:${m.id}`,
              `${spec.name}: ${card.name} (from ${zone}) and 1 blood to ${m.name}`, { minion: m.id, card: card.id, zone }));
          }
        }
      }
      return out;
    },
    applyChoice(frame, choice, ops) {
      const m = findMinion(ops.state, choice.params["minion"] ?? "");
      if (!m) return;
      ops.emit({ type: "PermanentLocked", cardId: frame.cardId });
      ops.emit({ type: "BloodGained", minion: m.id, amount: 1 });
      const zone = ZONES.find((z) => z === choice.params["zone"]);
      if (!zone) return;
      const card = (getSeat(ops.state, frame.seat)[zone] ?? []).find((c) => c.id === choice.params["card"]);
      if (!card) return;
      const found = specByName(card.name);
      ops.emit({ type: "CardLeftZone", seat: frame.seat, cardId: card.id, name: card.name, zone });
      ops.putPermanentInPlay({ card, seat: m.controller, attachTo: m.id, statics: found.permanent?.statics ?? {}, tags: found.permanent?.tags ?? [] });
      if (zone === "library") ops.shuffleLibrary(frame.seat);
      if (zone === "hand") ops.drawUpToHandSize(frame.seat);
    },
  });
}

function pathOfLilith(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    onLeaveReady(entry, owner, info, ops) {
      const me = controllerOf(entry, owner);
      if (entry.locked || info.how !== "torpor") return;
      const cf = [...ops.state.frames].reverse().find((f) => f.kind === "combat");
      if (cf?.kind !== "combat" || (cf.acting !== info.minion && cf.opposing !== info.minion)) return;
      const other = findMinion(ops.state, cf.acting === info.minion ? cf.opposing : cf.acting);
      if (!other || other.controller !== me || other.kind !== "vampire" || other.sect === "camarilla") return;
      ops.raiseChoice({ seat: me, cardName: spec.name, cardId: entry.card.id, key: "torture", params: { minion: info.minion }, optional: false });
    },
    choiceOptions(frame) {
      return [
        answerOption(spec.name, frame.cardId, "torture", "yes", `${spec.name}: lock it and put a torture counter on the vampire`, { yes: "yes" }),
        answerOption(spec.name, frame.cardId, "torture", "no", `${spec.name}: no`, {}),
      ];
    },
    applyChoice(frame, choice, ops) {
      const id = frame.params["minion"] ?? "";
      if (!choice.params["yes"] || !findMinion(ops.state, id)) return;
      ops.emit({ type: "PermanentLocked", cardId: frame.cardId });
      ops.addMinionCounters(id, "torture", 1);
    },
    // "During YOUR unlock phase, each Methuselah who controls any vampires
    // with torture counters burns 1 pool" — the Path's controller's phase,
    // and every Methuselah holding a tortured vampire, not their own.
    onAnyUnlock(entry, owner, unlocking, ops) {
      if (unlocking !== controllerOf(entry, owner)) return;
      for (const seat of ops.state.seats) {
        if (!seat.ousted && seat.minions.some((m) => m.kind === "vampire" && (m.counters?.["torture"] ?? 0) > 0)) {
          ops.emit({ type: "PoolBurned", seat: seat.id, amount: 1 });
        }
      }
    },
    onLeavePlay(_entry, _owner, ops) {
      for (const m of ops.state.seats.flatMap((s) => s.minions)) {
        const n = m.counters?.["torture"] ?? 0;
        if (n > 0) ops.addMinionCounters(m.id, "torture", -n);
      }
    },
  };
}

/** "Choose a ready Blood Brother you control. Move a unique Blood Brother of
 *  the same circle from your uncontrolled region to your ready region." */
function thickerThanBlood(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const pairs = (state: GameState, me: SeatId) => {
    const seat = getSeat(state, me);
    const inPlay = state.seats.flatMap((s) => s.minions.map((m) => m.name));
    return seat.minions
      .filter((m) => isReady(m) && m.clan === "Blood Brother")
      .flatMap((brother) => seat.uncontrolled
        .filter((u) => u.card.clan === "Blood Brother" && !u.card.nonUnique && !inPlay.includes(u.card.name) &&
          vampireCircle(u.card, false) === vampireCircle(brother))
        .map((u) => ({ brother, kin: u.card })));
  };
  return {
    ...base,
    options(card, ctx) {
      const [template] = base.options(card, ctx);
      if (!template || template.kind !== "playCard") return [];
      return pairs(ctx.state, ctx.seat).map(({ brother, kin }) => ({
        ...template,
        id: playOptionId(spec.name, null, brother.id, kin.id, card.id),
        label: `${spec.name}: ${brother.name} brings out ${kin.name}`,
        params: { brother: brother.id, kin: kin.id },
      }));
    },
    resolve(play, ops) {
      const found = pairs(ops.state, play.seat).some((p) => p.brother.id === play.params["brother"] && p.kin.id === play.params["kin"]);
      base.resolve(play, ops);
      if (found) ops.moveUncontrolledToReady(play.seat, play.params["kin"]!);
    },
  };
}

function nosferatuHosting(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const hidden = (state: GameState, me: SeatId) =>
    standing(state).filter((s) => s !== me).flatMap((s) => getSeat(state, s).uncontrolled.map((u) => ({ seat: s, card: u.card })));
  const prior = base.abilityOptions?.bind(base);
  const priorUse = base.useAbility?.bind(base);
  return {
    ...base,
    abilityOptions(entry, owner, ctx) {
      const out = prior?.(entry, owner, ctx) ?? [];
      const me = controllerOf(entry, owner);
      const turn = ctx.state.frames[0];
      if (ctx.window !== "turn.master" || ctx.seat !== me || ctx.turnSeat !== me) return out;
      if (turn?.kind !== "turn" || turn.masterActionsLeft < 1) return out;
      // Face down: the option names the owner and a position, never the card.
      return [...out, ...hidden(ctx.state, me).map((h, i) =>
        ability(spec.name, entry, `peek:${h.card.id}`, `look at uncontrolled vampire ${i + 1} of ${h.seat}`, { pick: h.card.id }))];
    },
    useAbility(entry, owner, choice, ops) {
      if (choice.params["do"] !== "peek") return priorUse?.(entry, owner, choice, ops);
      ops.spendMasterAction();
      ops.raiseChoice({ seat: controllerOf(entry, owner), cardName: spec.name, cardId: entry.card.id, key: "hosting", params: { pick: choice.params["pick"] ?? "" }, optional: false });
    },
    choiceOptions(frame, state) {
      const found = hidden(state, frame.seat).find((h) => h.card.id === frame.params["pick"]);
      return [answerOption(spec.name, frame.cardId, "hosting", "ok", found ? `${found.seat} holds ${found.card.name}` : "The card is gone")];
    },
    applyChoice() {},
  };
}

function kaymakliNightmares(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    resolve(play, ops) {
      base.resolve(play, ops);
      for (const id of standing(ops.state)) {
        const returned = getSeat(ops.state, id).uncontrolled.map((u) => u.card);
        if (returned.length === 0) continue;
        for (const card of returned) {
          for (const p of [...card.attached]) {
            ops.emit({ type: "CardBurned", cardId: p.card.id, name: p.card.name, seat: card.owner ?? id });
          }
          ops.emit({ type: "UncontrolledReturnedToCrypt", seat: id, minion: card.id });
        }
        ops.emit({ type: "CryptShuffled", seat: id });
        for (let i = 0; i < returned.length; i++) {
          const top = getSeat(ops.state, id).crypt[0];
          if (top) ops.emit({ type: "CryptCardDrawn", seat: id, minion: top.id });
        }
      }
    },
  };
}

/** "Put this card in play; it becomes a unique mortal ally with 1 life." */
function jakeWashington(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    resolve(play, ops) {
      ops.emit({ type: "AllyEnteredPlay", seat: play.seat, minion: play.card.id, cardId: play.card.id, name: spec.name, life: 1, strength: 0, bleed: 0, recruited: false, cost: 0 });
      ops.emit({ type: "PermanentEnteredPlay", seat: play.seat, cardId: play.card.id, name: spec.name, attachedTo: play.card.id, statics: {}, tags: ["mortal"] });
    },
    abilityOptions(entry, owner, ctx) {
      const jake = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (!jake || ctx.window !== "turn.unlock" || ctx.seat !== jake.controller || ctx.turnSeat !== ctx.seat) return [];
      return ctx.state.seats.flatMap((s) => s.minions)
        .filter((m) => m.kind === "vampire" && isReady(m) && m.blood === 0)
        .map((m) => ability(spec.name, entry, `feed:${m.id}`, `burn Jake to give ${m.name} up to 4 blood`, { minion: m.id }));
    },
    useAbility(entry, _owner, choice, ops) {
      const m = findMinion(ops.state, choice.params["minion"] ?? "");
      if (!m) return;
      ops.burnMinion(entry.card.id);
      ops.emit({ type: "BloodGained", minion: m.id, amount: Math.min(4, capacityOf(m)) });
    },
  };
}

/** "Beginning with you and going clockwise, each Methuselah can rearrange the
 *  equipment on their ready minions." Each piece is asked about in turn. */
function nod(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const gear = (state: GameState, id: SeatId) =>
    getSeat(state, id).minions.filter(isReady).flatMap((m) => m.attached.filter((p) => p.tags.includes("equipment")).map((p) => ({ p, m })));
  return {
    ...base,
    resolve(play, ops) {
      base.resolve(play, ops);
      const all = ops.state.seats;
      const from = all.findIndex((s) => s.id === play.seat);
      const order = all.map((_, i) => all[(from + i) % all.length]!).filter((s) => !s.ousted);
      const asks = order.flatMap((s) => getSeat(ops.state, s.id).minions.filter(isReady).length > 1
        ? gear(ops.state, s.id).map((g) => ({ seat: s.id, equipment: g.p.card.id }))
        : []);
      for (const q of asks.reverse()) {
        ops.raiseChoice({ seat: q.seat, cardName: spec.name, cardId: play.card.id, key: "nod", params: { equipment: q.equipment }, optional: false });
      }
    },
    choiceOptions(frame, state) {
      const found = gear(state, frame.seat).find((g) => g.p.card.id === frame.params["equipment"]);
      if (!found) return [answerOption(spec.name, frame.cardId, "nod", "gone", `${spec.name}: nothing to move`)];
      return getSeat(state, frame.seat).minions
        .filter((m) => isReady(m) && (m.id === found.m.id || !cannotBeEquipped(m, "equipment")))
        .map((m) => answerOption(spec.name, frame.cardId, "nod", `${found.p.card.id}:${m.id}`,
          m.id === found.m.id ? `Leave ${found.p.card.name} on ${m.name}` : `Move ${found.p.card.name} to ${m.name}`, { to: m.id }));
    },
    applyChoice(frame, choice, ops) {
      const found = gear(ops.state, frame.seat).find((g) => g.p.card.id === frame.params["equipment"]);
      const to = choice.params["to"];
      if (found && to && to !== found.m.id) ops.emit({ type: "EquipmentMoved", cardId: found.p.card.id, from: found.m.id, to });
    },
  };
}

export function masterHandlers(
  specByName: (name: string) => CardSpec,
  requires: (name: string) => string[],
  isDiscipline: (name: string) => boolean,
): CardHandler[] {
  const builders: Array<[name: string, build: (spec: CardSpec) => CardHandler]> = [
    ["Curse of Nitocris", curseOfNitocris],
    ["Vicissitude Poisoning", vicissitudePoisoning(requires)],
    ["Malkavian Derangement: Alternate Personality", alternatePersonality],
    ["Tragic Love Affair", tragicLoveAffair],
    ["Steam Tunnels", steamTunnels],
    ["Prophecies of Gehenna", propheciesOfGehenna],
    ["Virolax Facility", virolaxFacility],
    ["The Mithraeum, London", mithraeum],
    ["Path of Death and the Soul", pathOfDeathAndTheSoul(specByName, isDiscipline)],
    ["The Path of Lilith", pathOfLilith],
    ["Thicker than Blood", thickerThanBlood],
    ["Nosferatu Hosting", nosferatuHosting],
    ["Kaymakli Nightmares", kaymakliNightmares],
    ["Jake Washington", jakeWashington],
    ["Nod", nod],
  ];
  return builders.map(([name, build]) => build(specByName(name)));
}
