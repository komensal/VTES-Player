/**
 * Events whose text no `CardSpec` clause expresses. Each is
 * `compileSpec(spec)` plus its own hooks.
 */

import type { CardHandler, EngineOps, GameState, LegalOption, MinionState, PermanentInPlay, SeatId } from "../../engine/index.ts";
import { capacityOf, findMinion, getSeat, isReady, minionHasTag, predatorOf } from "../../engine/index.ts";
import { compileSpec } from "./compile.ts";
import type { CardSpec } from "./spec.ts";

type Owner = { seat: SeatId; minion: string | null };

const controllerOf = (entry: PermanentInPlay, owner: Owner): SeatId => entry.controller ?? owner.seat;
const allMinions = (state: GameState): MinionState[] => state.seats.filter((s) => !s.ousted).flatMap((s) => s.minions);

function ability(name: string, entry: PermanentInPlay, key: string, label: string, params: Record<string, string> = {}): LegalOption {
  return { id: `ability:${name}:${entry.card.id}:${key}`, kind: "useAbility", label: `${name}: ${label}`, source: entry.card.id, params: { do: key.split(":")[0]!, ...params } };
}

function answer(name: string, cardId: string, key: string, suffix: string, label: string, params: Record<string, string> = {}): LegalOption {
  return { id: `choice:${name}:${cardId}:${key}:${suffix}`, kind: "answerChoice", label: `${name}: ${label}`, params };
}

const turnStamp = (state: GameState): string => {
  const t = state.frames[0];
  return t?.kind === "turn" ? `${t.turnNumber}:${t.seat}` : "";
};

/** "Once each master phase, a Methuselah can use a master phase action to
 *  exchange a master card in their hand for one in their ash heap." */
function anthelios(spec: CardSpec): CardHandler {
    const base = compileSpec(spec);
    return {
      ...base,
      abilityAnySeat: true,
      abilityOptions(entry, _owner, ctx) {
        const isMaster = (name: string) => ctx.registry[name]?.isMasterCard === true;
        const turn = ctx.state.frames[0];
        if (ctx.window !== "turn.master" || ctx.seat !== ctx.turnSeat || turn?.kind !== "turn" || turn.masterActionsLeft <= 0) return [];
        if (entry.chosen === turnStamp(ctx.state)) return [];
        const seat = getSeat(ctx.state, ctx.seat);
        const out: LegalOption[] = [];
        for (const h of seat.hand.filter((c) => isMaster(c.name))) {
          for (const a of (seat.ashHeap ?? []).filter((c) => !c.crypt && isMaster(c.name) && c.name !== h.name)) {
            out.push(ability(spec.name, entry, `swap:${h.id}:${a.id}`, `exchange ${h.name} for ${a.name}`, { hand: h.id, ash: a.id, seat: ctx.seat }));
          }
        }
        return out;
      },
      useAbility(entry, _owner, choice, ops) {
        entry.chosen = turnStamp(ops.state);
        ops.spendMasterAction();
        ops.exchangeHandWithAshHeap(choice.params["seat"]!, choice.params["hand"]!, choice.params["ash"]!);
      },
    };
}

/** "A Methuselah may use a discard phase action to burn this card if their
 *  minions attempted no actions in the current turn." */
function nsaTrio(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const acted = (state: GameState, seat: SeatId): boolean => {
    for (let i = state.eventLog.length - 1; i >= 0; i--) {
      const e = state.eventLog[i]!;
      if (e.type === "TurnBegan") return false;
      if (e.type === "ActionAnnounced" && findMinion(state, e.acting)?.controller === seat) return true;
    }
    return false;
  };
  return {
    ...base,
    abilityAnySeat: true,
    abilityOptions(entry, _owner, ctx) {
      const turn = ctx.state.frames[0];
      if (ctx.window !== "turn.discard" || ctx.seat !== ctx.turnSeat || turn?.kind !== "turn" || (turn.discardActionsLeft ?? 1) <= 0) return [];
      if (acted(ctx.state, ctx.seat)) return [];
      return [ability(spec.name, entry, "retire", "use a discard phase action to burn it")];
    },
    useAbility(entry, _owner, _choice, ops) {
      ops.spendDiscardPhaseAction();
      ops.burnPermanent(entry.card.id);
    },
  };
}

/** "During your discard phase, you can burn a vampire with capacity 2 or less,
 *  and your predator takes control of this card (even if you do not)." */
function scourge(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const prey = (state: GameState) => allMinions(state).filter((m) => m.kind === "vampire" && capacityOf(m) <= 2);
  return {
    ...base,
    onDiscardPhase(entry, owner, turnSeat, ops) {
      const mine = controllerOf(entry, owner);
      if (turnSeat !== mine) return;
      ops.raiseChoice({ seat: mine, cardName: spec.name, cardId: entry.card.id, key: "scourge", params: {}, optional: false });
    },
    choiceOptions(frame, state) {
      return [
        ...prey(state).map((m) => answer(spec.name, frame.cardId, "scourge", m.id, `burn ${m.name}`, { minion: m.id })),
        answer(spec.name, frame.cardId, "scourge", "none", "burn nothing", {}),
      ];
    },
    applyChoice(frame, choice, ops) {
      const target = choice.params["minion"];
      if (target && findMinion(ops.state, target)) ops.burnMinion(target);
      ops.changePermanentControl(frame.cardId, predatorOf(ops.state, frame.seat));
    },
  };
}

/** "During your discard phase, burn another event at random. Other Methuselahs
 *  can use a discard phase action and burn X pool to burn this card, where X
 *  is the number of other events in play." */
function uncoiling(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const others = (state: GameState, self: string) =>
    state.seats.flatMap((s) => s.permanents).filter((p) => p.tags.includes("event") && p.card.id !== self);
  return {
    ...base,
    onDiscardPhase(entry, owner, turnSeat, ops) {
      if (turnSeat !== controllerOf(entry, owner)) return;
      const pool = others(ops.state, entry.card.id);
      if (pool.length > 0) ops.burnPermanent(pool[ops.randomIndex(pool.length)]!.card.id);
    },
    abilityAnySeat: true,
    abilityOptions(entry, owner, ctx) {
      const turn = ctx.state.frames[0];
      if (ctx.window !== "turn.discard" || ctx.seat !== ctx.turnSeat || turn?.kind !== "turn" || (turn.discardActionsLeft ?? 1) <= 0) return [];
      if (ctx.seat === controllerOf(entry, owner)) return [];
      const x = others(ctx.state, entry.card.id).length;
      if (getSeat(ctx.state, ctx.seat).pool < x) return [];
      return [ability(spec.name, entry, "coil", `use a discard phase action and burn ${x} pool to burn it`, { seat: ctx.seat })];
    },
    useAbility(entry, _owner, choice, ops) {
      const x = others(ops.state, entry.card.id).length;
      ops.spendDiscardPhaseAction();
      if (x > 0) ops.emit({ type: "PoolBurned", seat: choice.params["seat"]!, amount: x });
      ops.burnPermanent(entry.card.id);
    },
  };
}

/** "Put this card in play with 10 counters. Whenever a non-Anarch vampire takes
 *  an action, burn a counter. Burn this card when it has no counters. During
 *  your unlock phase, each anarch burns 1 blood or becomes Camarilla, and each
 *  ally burns 1 life." */
function waitingGame(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onActionAnnounced(entry, owner, info, ops) {
      base.onActionAnnounced?.(entry, owner, info, ops);
      const m = findMinion(ops.state, info.minion);
      if (m?.kind !== "vampire" || m.sect === "anarch" || (entry.counters ?? 0) <= 0) return;
      ops.removeCounters(entry.card.id, 1);
      if ((entry.counters ?? 0) <= 0) ops.burnPermanent(entry.card.id);
    },
    onControllerUnlock(entry, owner, ops) {
      base.onControllerUnlock?.(entry, owner, ops);
      const anarchs = allMinions(ops.state).filter((m) => m.kind === "vampire" && m.sect === "anarch");
      for (const m of allMinions(ops.state)) {
        if (m.kind === "ally") ops.emit({ type: "BloodBurned", minion: m.id, amount: 1 });
      }
      for (const m of allMinions(ops.state)) {
        if (m.kind === "ally" && m.blood <= 0) ops.burnMinion(m.id);
      }
      // The last frame raised is asked first.
      for (const m of anarchs.reverse()) {
        ops.raiseChoice({ seat: m.controller, cardName: spec.name, cardId: entry.card.id, key: "wait", params: { minion: m.id }, optional: false });
      }
    },
    choiceOptions(frame, state) {
      const m = findMinion(state, frame.params["minion"]!);
      if (!m) return [];
      return [
        ...(m.blood > 0 ? [answer(spec.name, frame.cardId, "wait", "blood", `${m.name} burns 1 blood`, { do: "blood" })] : []),
        answer(spec.name, frame.cardId, "wait", "camarilla", `${m.name} becomes Camarilla`, { do: "camarilla" }),
      ];
    },
    applyChoice(frame, choice, ops) {
      const minion = frame.params["minion"]!;
      if (!findMinion(ops.state, minion)) return;
      if (choice.params["do"] === "blood") ops.emit({ type: "BloodBurned", minion, amount: 1 });
      else ops.emit({ type: "MinionSectChanged", minion, sect: "camarilla" });
    },
  };
}

/** "During your next discard phase, you must burn this card, and you may either
 *  burn a vampire in torpor or, by locking a ready werewolf ally you control or
 *  discarding a White Nights Massacre from your hand, burn all vampires in
 *  torpor." */
function whiteNights(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const torpid = (state: GameState) => allMinions(state).filter((m) => m.kind === "vampire" && m.inTorpor);
  return {
    ...base,
    onDiscardPhase(entry, owner, turnSeat, ops) {
      const mine = controllerOf(entry, owner);
      if (turnSeat !== mine) return;
      ops.raiseChoice({ seat: mine, cardName: spec.name, cardId: entry.card.id, key: "massacre", params: {}, optional: false });
    },
    choiceOptions(frame, state) {
      const sleepers = torpid(state);
      const seat = getSeat(state, frame.seat);
      const out = sleepers.map((m) => answer(spec.name, frame.cardId, "massacre", m.id, `burn ${m.name}`, { minion: m.id }));
      if (sleepers.length > 0) {
        for (const w of seat.minions.filter((m) => m.kind === "ally" && isReady(m) && !m.locked && minionHasTag(m, "werewolf"))) {
          out.push(answer(spec.name, frame.cardId, "massacre", `all:${w.id}`, `lock ${w.name}: burn all vampires in torpor`, { lock: w.id }));
        }
        for (const c of seat.hand.filter((c) => c.name === spec.name)) {
          out.push(answer(spec.name, frame.cardId, "massacre", `all:${c.id}`, "discard a copy: burn all vampires in torpor", { discard: c.id }));
        }
      }
      return [...out, answer(spec.name, frame.cardId, "massacre", "none", "just burn this card", {})];
    },
    applyChoice(frame, choice, ops) {
      const { minion, lock, discard } = choice.params;
      if (minion && findMinion(ops.state, minion)) ops.burnMinion(minion);
      if (lock) ops.emit({ type: "MinionLocked", minion: lock });
      if (discard) ops.discardFromHand(frame.seat, discard, true);
      if (lock || discard) for (const m of torpid(ops.state)) ops.burnMinion(m.id);
      ops.burnPermanent(frame.cardId);
    },
  };
}

/** "Vampires with capacity greater than X are considered vampires with capacity
 *  X (minimum of 1), where X is the number of counters on this card." */
function wormwood(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const everyVampire = (state: GameState): MinionState[] => [
    ...allMinions(state).filter((m) => m.kind === "vampire"),
    ...state.seats.flatMap((s) => s.uncontrolled.map((u) => u.card)),
  ];
  return {
    ...base,
    onStateCheck(entry, owner, ops) {
      base.onStateCheck?.(entry, owner, ops);
      const x = Math.max(1, entry.counters ?? 0);
      let changed = false;
      for (const m of everyVampire(ops.state)) {
        if (m.capacityCeiling === x) continue;
        m.capacityCeiling = x;
        changed = true;
      }
      // The excess drains off to the blood bank (p. 6).
      for (const m of allMinions(ops.state)) {
        if (m.kind !== "vampire" || m.blood <= capacityOf(m)) continue;
        ops.emit({ type: "BloodBurned", minion: m.id, amount: m.blood - capacityOf(m) });
        changed = true;
      }
      return changed;
    },
    onLeavePlay(entry, owner, ops) {
      base.onLeavePlay?.(entry, owner, ops);
      for (const m of everyVampire(ops.state)) delete m.capacityCeiling;
    },
  };
}

export function eventHandlers(specByName: (name: string) => CardSpec): CardHandler[] {
  const builders: Array<[string, (spec: CardSpec) => CardHandler]> = [
    ["Anthelios, The Red Star", anthelios],
    ["NSA Trio", nsaTrio],
    ["Scourge of the Enochians", scourge],
    ["The Uncoiling", uncoiling],
    ["Waiting Game", waitingGame],
    ["White Nights Massacre", whiteNights],
    ["Wormwood", wormwood],
  ];
  return builders.map(([name, build]) => build(specByName(name)));
}
