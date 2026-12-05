/**
 * Political actions whose terms or effects no referendum primitive expresses.
 *
 * Each is `compileSpec(spec)` plus the three referendum hooks. The one rule
 * they share is asked in one place: "cannot be used or played if the
 * conditions for the terms of the referendum cannot be met (e.g. no legal
 * selection)" [LSJ 20100129] — the play options are filtered through the same
 * terms function the caller will later choose from.
 */

import type {
  CardHandler,
  CardInstanceId,
  EngineOps,
  GameState,
  LegalOption,
  MinionId,
  MinionState,
  PermanentInPlay,
  PlayContext,
  ReferendumFrame,
  SeatId,
} from "../../engine/index.ts";
import {
  cannotBeEquipped,
  capacityOf,
  disciplinesOf,
  findMinion,
  getSeat,
  isBlackHand,
  isReady,
  playOptionId,
  preyOf,
} from "../../engine/index.ts";
import { prospectiveBleed, uncontrolledCanTakeCounters } from "../../engine/derived.ts";
import { isSeraph } from "../../engine/state.ts";
import { allocToParams, compileSpec, enumerateAllocations, parseAlloc } from "./compile.ts";
import type { CardSpec } from "./spec.ts";

type Terms = Array<{ key: string; label: string; params: Record<string, string> }>;

/** The one answer of a referendum with nothing to choose. */
const NO_TERMS: Terms = [{ key: "-", label: "Call the referendum", params: {} }];

function standing(state: GameState): SeatId[] {
  return state.seats.filter((s) => !s.ousted).map((s) => s.id);
}

function minionsInPlay(state: GameState): MinionState[] {
  return state.seats.filter((s) => !s.ousted).flatMap((s) => s.minions);
}

function vampiresInPlay(state: GameState): MinionState[] {
  return minionsInPlay(state).filter((m) => m.kind === "vampire");
}

function minionTerm(m: MinionState, label = `Choose ${m.name} (${m.controller})`): Terms[number] {
  return { key: m.id, label, params: { minion: m.id } };
}

interface Referendum {
  terms(caller: SeatId, calling: MinionId | null, state: GameState, frame: ReferendumFrame | null): Terms;
  apply(frame: ReferendumFrame, ops: EngineOps): void;
  setup?(frame: ReferendumFrame, state: GameState): void;
}

function referendum(spec: CardSpec, r: Referendum): CardHandler {
  const base = compileSpec(spec);
  const playable = (ctx: PlayContext, options: LegalOption[]): LegalOption[] =>
    options.filter(
      (o) => o.kind !== "playCard" || r.terms(ctx.seat, o.minion, ctx.state, null).length > 0,
    );
  return {
    ...base,
    options(card, ctx) {
      return playable(ctx, base.options(card, ctx));
    },
    referendumTerms(frame, state) {
      // The later "burn this card" referendum the card itself grants has no
      // terms; it burns the card.
      if (frame.fromCardInPlay) return [];
      return r.terms(frame.caller, frame.callingMinion, state, frame).map((t) => ({
        id: `terms:${t.key}`,
        kind: "chooseTerms" as const,
        label: t.label,
        params: t.params,
      }));
    },
    referendumSetup(frame, state) {
      base.referendumSetup?.(frame, state);
      r.setup?.(frame, state);
    },
    applyReferendum(frame, ops) {
      if (frame.fromCardInPlay) {
        if (frame.cardInstanceId) ops.burnPermanent(frame.cardInstanceId);
        return;
      }
      r.apply(frame, ops);
    },
  };
}

/** "Put this card on the chosen vampire": the card in the referendum frame
 *  becomes an attachment controlled by that vampire's controller. */
function attachReferendumCard(
  spec: CardSpec,
  frame: ReferendumFrame,
  ops: EngineOps,
  target: MinionState,
  extraTags: string[] = [],
): CardInstanceId | null {
  if (!frame.cardInstanceId) return null;
  ops.putPermanentInPlay({
    card: { id: frame.cardInstanceId, name: spec.name },
    seat: target.controller,
    attachTo: target.id,
    statics: spec.permanent?.statics ?? {},
    tags: [...(spec.permanent?.tags ?? []), ...extraTags],
  });
  return frame.cardInstanceId;
}

function crusadeAragon(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms: () => NO_TERMS,
    apply(frame, ops) {
      // "If Lucita is in play and is Sabbat, put this card on her instead."
      const lucita = vampiresInPlay(ops.state).find(
        (m) => m.name.startsWith("Lucita") && m.sect === "sabbat",
      );
      const target = lucita ?? (frame.callingMinion ? findMinion(ops.state, frame.callingMinion) : null);
      if (!target) return;
      if (attachReferendumCard(spec, frame, ops, target, ["title"]) === null) return;
      ops.emit({ type: "TitleGranted", minion: target.id, title: "archbishop", city: "Aragon" });
    },
  });
}

function honorTheElders(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms: () => NO_TERMS,
    apply(_frame, ops) {
      for (const m of vampiresInPlay(ops.state)) {
        if (isReady(m) && capacityOf(m) >= 8 && m.blood < capacityOf(m)) {
          ops.emit({ type: "BloodGained", minion: m.id, amount: 1 });
        }
      }
      for (const s of ops.state.seats) {
        if (s.ousted) continue;
        for (const u of s.uncontrolled) {
          if (capacityOf(u.card) >= 8 && uncontrolledCanTakeCounters(u)) {
            ops.emit({ type: "UncontrolledBloodAdded", seat: s.id, minion: u.card.id, amount: 1 });
          }
        }
      }
    },
  });
}

function justicarRetribution(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms: () => NO_TERMS,
    apply(_frame, ops) {
      // "The bleed amount each vampire would have when attempting to bleed
      // his prey" [RTR 19980623]. Read for all of them first, then burn.
      const doomed = vampiresInPlay(ops.state)
        .filter((m) => prospectiveBleed(ops.state, m, preyOf(ops.state, m.controller)) >= 3)
        .map((m) => m.id);
      for (const id of doomed) if (findMinion(ops.state, id)) ops.burnMinion(id);
    },
  });
}

function benefitPerformance(spec: CardSpec): CardHandler {
  const clan = "Daughter of Cacophony";
  return referendum(spec, {
    terms: () => NO_TERMS,
    apply(frame, ops) {
      const daughters = getSeat(ops.state, frame.caller).minions.filter(
        (m) => m.kind === "vampire" && m.clan === clan && isReady(m),
      ).length;
      if (daughters > 0) ops.emit({ type: "PoolGained", seat: frame.caller, amount: daughters });
      const supporters = new Set(
        frame.votes.flatMap((v) => (v.inFavor && v.count > 0 && v.minion ? [v.minion] : [])),
      );
      for (const id of supporters) {
        const m = findMinion(ops.state, id);
        if (m && m.kind === "vampire" && m.clan !== clan && m.blood < capacityOf(m)) {
          ops.emit({ type: "BloodGained", minion: id, amount: 1 });
        }
      }
    },
  });
}

function mightOfTheCamarilla(spec: CardSpec): CardHandler {
  const handler = referendum(spec, {
    terms: () => NO_TERMS,
    apply(frame, ops) {
      const asked = ops.state.seats.filter((s) => !s.ousted && s.uncontrolled.length > 0);
      for (const s of [...asked].reverse()) {
        ops.raiseChoice({
          seat: s.id,
          cardName: spec.name,
          cardId: frame.cardInstanceId ?? frame.actionId,
          key: "mightBurn",
          optional: false,
        });
      }
    },
  });
  return {
    ...handler,
    choiceOptions(frame, state) {
      return getSeat(state, frame.seat).uncontrolled.map((u) => ({
        id: `choice:${spec.name}:${frame.cardId}:mightBurn:${u.card.id}`,
        kind: "answerChoice" as const,
        label: `${spec.name}: burn ${u.card.name} from your uncontrolled region`,
        params: { minion: u.card.id },
      }));
    },
    applyChoice(frame, choice, ops) {
      const id = choice.params["minion"];
      if (id && getSeat(ops.state, frame.seat).uncontrolled.some((u) => u.card.id === id)) {
        ops.emit({ type: "UnseenVampireBurned", seat: frame.seat, minion: id, from: "uncontrolled" });
      }
    },
  };
}

function findingThePath(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms(_caller, _calling, state) {
      const seats = standing(state);
      const out: Terms = [];
      for (let mask = 1; mask < 1 << seats.length; mask++) {
        const chosen = seats.filter((_, i) => mask & (1 << i));
        if (chosen.length * 2 < seats.length) continue;
        out.push({
          key: chosen.join(","),
          label: `${chosen.join(", ")} burn 1 pool; the others gain 1`,
          params: { seats: chosen.join(",") },
        });
      }
      return out;
    },
    apply(frame, ops) {
      const list = frame.terms["seats"];
      if (!list) return;
      const chosen = list.split(",");
      for (const id of standing(ops.state)) {
        ops.emit({ type: chosen.includes(id) ? "PoolBurned" : "PoolGained", seat: id, amount: 1 });
      }
    },
  });
}

function codeOfMilanSuspended(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms(_caller, _calling, state) {
      return state.edge === null
        ? []
        : [{ key: state.edge, label: `${state.edge} (the Edge) burns 1 pool`, params: { seat: state.edge } }];
    },
    apply(frame, ops) {
      const seat = frame.terms["seat"];
      if (seat && !getSeat(ops.state, seat).ousted) ops.emit({ type: "PoolBurned", seat, amount: 1 });
    },
  });
}

/** [mel] allocate 4 pool of burns; [MEL] and a chosen Methuselah gains 1. */
function lilyPrelude(spec: CardSpec): CardHandler {
  const playedSuperior = (state: GameState, card: CardInstanceId | null | undefined): boolean => {
    for (let i = state.eventLog.length - 1; i >= 0; i--) {
      const ev = state.eventLog[i]!;
      if (ev.type === "CardPlayed" && ev.cardId === card) return ev.mode === "superior";
    }
    return false;
  };
  const base = referendum(spec, {
    terms(_caller, _calling, state, frame) {
      const seats = standing(state);
      const allocations = enumerateAllocations(seats, 4, 1).map(allocToParams);
      if (!frame || !playedSuperior(state, frame.cardInstanceId)) {
        return allocations.map((a) => ({ key: a, label: `Allocate: ${a}`, params: { alloc: a } }));
      }
      return seats.flatMap((chosen) =>
        allocations.map((a) => ({
          key: `${chosen}:${a}`,
          label: `${chosen} gains 1; allocate ${a}`,
          params: { chosen, alloc: a },
        })),
      );
    },
    apply(frame, ops) {
      const alloc = frame.terms["alloc"];
      if (!alloc) return;
      for (const [seat, amount] of parseAlloc(alloc)) {
        ops.emit({ type: "PoolBurned", seat, amount });
      }
      const chosen = frame.terms["chosen"];
      if (chosen) ops.emit({ type: "PoolGained", seat: chosen, amount: 1 });
    },
  });
  return {
    ...base,
    options(card, ctx) {
      return base.options(card, ctx).flatMap((o) => {
        if (o.kind !== "playCard" || !o.minion) return [o];
        const m = findMinion(ctx.state, o.minion);
        const level = m ? disciplinesOf(m)["mel"] : undefined;
        if (!m || !level) return [];
        if (level !== "superior") return [o];
        return [o, {
          ...o,
          id: playOptionId(spec.name, "superior", m.id, card.id),
          label: `${spec.name} (superior) — ${m.name}`,
          mode: "superior" as const,
        }];
      });
    },
  };
}

function protectThineOwn(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms(_caller, calling, state) {
      const actor = calling ? findMinion(state, calling) : null;
      const inner = actor?.title === "innerCircle";
      return vampiresInPlay(state)
        .filter((m) => m.sect !== "camarilla" && (inner || capacityOf(m) < 6))
        .map((m) => minionTerm(m, `Burn ${m.name} (${m.controller})`));
    },
    apply(frame, ops) {
      const id = frame.terms["minion"];
      if (id && findMinion(ops.state, id)) ops.burnMinion(id);
    },
  });
}

function autoDaFe(spec: CardSpec): CardHandler {
  const handler = referendum(spec, {
    terms(_caller, _calling, state) {
      return vampiresInPlay(state)
        .filter((m) => capacityOf(m) < 8)
        .map((m) => minionTerm(m, `${m.name} (${m.controller}): burn ${8 - capacityOf(m)} pool or the vampire`));
    },
    apply(frame, ops) {
      const id = frame.terms["minion"];
      const m = id ? findMinion(ops.state, id) : null;
      if (!m || capacityOf(m) >= 8) return;
      ops.raiseChoice({
        seat: m.controller,
        cardName: spec.name,
        cardId: frame.cardInstanceId ?? frame.actionId,
        key: "autoDaFe",
        params: { minion: m.id },
        optional: false,
      });
    },
  });
  return {
    ...handler,
    choiceOptions(frame, state) {
      const m = findMinion(state, frame.params["minion"] ?? "");
      if (!m) return [];
      const x = 8 - capacityOf(m);
      const prefix = `choice:${spec.name}:${frame.cardId}:autoDaFe`;
      const out: LegalOption[] = [];
      if (getSeat(state, frame.seat).pool >= x) {
        out.push({ id: `${prefix}:pool`, kind: "answerChoice", label: `${spec.name}: burn ${x} pool`, params: { pay: String(x) } });
      }
      out.push({ id: `${prefix}:burn`, kind: "answerChoice", label: `${spec.name}: burn ${m.name}`, params: { pay: "" } });
      return out;
    },
    applyChoice(frame, choice, ops) {
      const pay = Number(choice.params["pay"] || "0");
      if (pay > 0) {
        ops.emit({ type: "PoolBurned", seat: frame.seat, amount: pay });
        return;
      }
      const id = frame.params["minion"] ?? "";
      if (findMinion(ops.state, id)) ops.burnMinion(id);
    },
  };
}

function wrathOfTheInnerCircle(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms(_caller, _calling, state) {
      return vampiresInPlay(state)
        .filter((m) => isReady(m) && m.title === "justicar")
        .map((m) => minionTerm(m));
    },
    apply(frame, ops) {
      const m = findMinion(ops.state, frame.terms["minion"] ?? "");
      if (!m || !isReady(m) || m.title !== "justicar") return;
      ops.emit({ type: "TitleLost", minion: m.id });
      attachReferendumCard(spec, frame, ops, m);
    },
  });
}

function sabbatInquisitor(spec: CardSpec): CardHandler {
  const eligible = (m: MinionState): boolean =>
    m.sect === "sabbat" && !m.attached.some((p) => p.tags.includes("Inquisitor"));
  return referendum(spec, {
    terms(_caller, _calling, state) {
      return vampiresInPlay(state).filter(eligible).map((m) => minionTerm(m, `${m.name} (${m.controller}) becomes an Inquisitor`));
    },
    apply(frame, ops) {
      const m = findMinion(ops.state, frame.terms["minion"] ?? "");
      if (!m || !eligible(m)) return;
      attachReferendumCard(spec, frame, ops, m);
    },
  });
}

/** "Put this card in play and each <clan> can choose to become Camarilla.
 *  As any <clan> enters play, they can choose to become Camarilla." */
function acceptance(clan: string): (spec: CardSpec) => CardHandler {
  return (spec) => {
    const ask = (m: MinionState, cardId: CardInstanceId, ops: EngineOps): void => {
      if (m.kind !== "vampire" || m.clan !== clan || m.sect === "camarilla") return;
      ops.raiseChoice({
        seat: m.controller,
        cardName: spec.name,
        cardId,
        key: "accept",
        params: { minion: m.id },
        optional: false,
      });
    };
    return {
      ...compileSpec(spec),
      onEnterPlay(entry, _owner, ops) {
        for (const m of [...vampiresInPlay(ops.state)].reverse()) ask(m, entry.card.id, ops);
      },
      onVampireEnteredPlay(entry, _owner, vampire, ops) {
        ask(vampire, entry.card.id, ops);
      },
      choiceOptions(frame, state) {
        const m = findMinion(state, frame.params["minion"] ?? "");
        const prefix = `choice:${spec.name}:${frame.cardId}:accept:${frame.params["minion"]}`;
        const out: LegalOption[] = [];
        if (m) {
          out.push({ id: `${prefix}:camarilla`, kind: "answerChoice", label: `${m.name} becomes Camarilla`, params: { join: "yes" } });
        }
        out.push({ id: `${prefix}:keep`, kind: "answerChoice", label: `${m?.name ?? "The vampire"} keeps their sect`, params: { join: "" } });
        return out;
      },
      applyChoice(frame, choice, ops) {
        const id = frame.params["minion"] ?? "";
        if (choice.params["join"] && findMinion(ops.state, id)) {
          ops.emit({ type: "MinionSectChanged", minion: id, sect: "camarilla" });
        }
      },
    };
  };
}

function equipmentInPlay(state: GameState): Array<{ entry: PermanentInPlay; bearer: MinionState }> {
  return minionsInPlay(state).flatMap((bearer) =>
    bearer.attached.filter((entry) => entry.tags.includes("equipment")).map((entry) => ({ entry, bearer })),
  );
}

function confiscation(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms(_caller, _calling, state) {
      return equipmentInPlay(state).flatMap(({ entry, bearer }) =>
        minionsInPlay(state)
          .filter((m) => m.id !== bearer.id && !cannotBeEquipped(m, "equipment"))
          .map((m) => ({
            key: `${entry.card.id}:${m.id}`,
            label: `${m.name} (${m.controller}) takes ${entry.card.name} from ${bearer.name}`,
            params: { equipment: entry.card.id, minion: m.id },
          })),
      );
    },
    apply(frame, ops) {
      const found = equipmentInPlay(ops.state).find((x) => x.entry.card.id === frame.terms["equipment"]);
      const to = findMinion(ops.state, frame.terms["minion"] ?? "");
      if (!found || !to || found.bearer.id === to.id || cannotBeEquipped(to, "equipment")) return;
      ops.emit({ type: "EquipmentMoved", cardId: found.entry.card.id, from: found.bearer.id, to: to.id });
    },
  });
}

function secretMustBeKept(spec: CardSpec): CardHandler {
  const servants = (state: GameState) => [
    ...minionsInPlay(state)
      .filter((m) => m.kind === "ally")
      .map((m) => ({ id: m.id, name: m.name, seat: m.controller, ally: true })),
    ...minionsInPlay(state).flatMap((m) =>
      m.attached
        .filter((p) => p.tags.includes("retainer"))
        .map((p) => ({ id: p.card.id, name: p.card.name, seat: p.controller ?? m.controller, ally: false })),
    ),
  ];
  return referendum(spec, {
    terms(_caller, calling, state) {
      const all = servants(state);
      const magaji = (calling ? findMinion(state, calling) : null)?.title === "magaji";
      const picks = all.map((a) => [a]);
      if (magaji) all.forEach((a, i) => all.slice(i + 1).forEach((b) => picks.push([a, b])));
      return picks.map((pick) => ({
        key: pick.map((x) => x.id).join(","),
        label: `Burn ${pick.map((x) => `${x.name} (${x.seat})`).join(" and ")}`,
        params: { targets: pick.map((x) => x.id).join(",") },
      }));
    },
    apply(frame, ops) {
      const wanted = (frame.terms["targets"] ?? "").split(",");
      const doomed = servants(ops.state).filter((x) => wanted.includes(x.id));
      for (const x of doomed) {
        if (x.ally) {
          if (findMinion(ops.state, x.id)) ops.burnMinion(x.id);
        } else if (servants(ops.state).some((y) => y.id === x.id)) {
          ops.burnPermanent(x.id);
        }
      }
      for (const seat of new Set(doomed.map((x) => x.seat))) {
        ops.emit({ type: "PoolBurned", seat, amount: 1 });
      }
    },
  });
}

function patsy(spec: CardSpec): CardHandler {
  const target = (m: MinionState) => m.title !== null && m.sect !== "anarch";
  return referendum(spec, {
    terms(caller, _calling, state) {
      // "Only usable if you control the Edge."
      if (state.edge !== caller) return [];
      return vampiresInPlay(state).filter(target).map((m) => minionTerm(m, `${m.name} (${m.controller}) loses the title`));
    },
    apply(frame, ops) {
      const m = findMinion(ops.state, frame.terms["minion"] ?? "");
      // "You burn the Edge to remove that vampire's title and burn 2 pool".
      if (!m || !target(m) || ops.state.edge !== frame.caller) return;
      ops.burnEdge(frame.caller);
      ops.emit({ type: "TitleLost", minion: m.id });
      ops.emit({ type: "PoolBurned", seat: m.controller, amount: 2 });
    },
  });
}

function peaceOfKhetamon(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms(_caller, _calling, state) {
      return vampiresInPlay(state).filter((m) => m.inTorpor).map((m) => minionTerm(m, `${m.name} (${m.controller}) returns to the uncontrolled region`));
    },
    apply(frame, ops) {
      const m = findMinion(ops.state, frame.terms["minion"] ?? "");
      if (m?.inTorpor) ops.emit({ type: "MovedToUncontrolled", seat: m.controller, minion: m.id });
    },
  });
}

function seraph(spec: CardSpec): CardHandler {
  const eligible = (m: MinionState) => isBlackHand(m) && !isSeraph(m) && capacityOf(m) > 5;
  return referendum(spec, {
    terms(_caller, _calling, state) {
      return vampiresInPlay(state).filter(eligible).map((m) => minionTerm(m, `${m.name} (${m.controller}) becomes a Seraph`));
    },
    // "Non-Sabbat vampires cannot cast votes or ballots in this referendum."
    setup(frame) {
      frame.voteRestriction = { sect: "sabbat" };
    },
    apply(frame, ops) {
      const m = findMinion(ops.state, frame.terms["minion"] ?? "");
      if (!m || !eligible(m)) return;
      if (attachReferendumCard(spec, frame, ops, m) === null) return;
      if (m.blood < capacityOf(m)) {
        ops.emit({ type: "BloodGained", minion: m.id, amount: Math.min(2, capacityOf(m) - m.blood) });
      }
    },
  });
}

function handIntervention(spec: CardSpec): CardHandler {
  const chosen = (state: GameState, seat: SeatId) =>
    getSeat(state, seat).permanents.some((p) => p.card.name === spec.name);
  const base = referendum(spec, {
    terms(_caller, _calling, state) {
      return standing(state)
        .filter((id) => !chosen(state, id))
        .map((id) => ({ key: id, label: `${id} gets -1 hand size`, params: { seat: id } }));
    },
    apply(frame, ops) {
      const seat = frame.terms["seat"];
      if (!seat || !frame.cardInstanceId || getSeat(ops.state, seat).ousted || chosen(ops.state, seat)) return;
      // It sits in front of the chosen Methuselah, who suffers it, while the
      // caller stays its controller.
      ops.putPermanentInPlay({
        card: { id: frame.cardInstanceId, name: spec.name },
        seat,
        controller: frame.caller,
        attachTo: null,
        statics: spec.permanent?.statics ?? {},
        tags: [spec.name],
      });
    },
  });
  return {
    ...base,
    abilityAnySeat: true,
    abilityOptions(entry, _owner, ctx) {
      const sufferer = getSeat(ctx.state, ctx.seat).permanents.some((p) => p.card.id === entry.card.id);
      if (!sufferer || ctx.seat !== ctx.turnSeat || ctx.state.edge !== ctx.seat) return [];
      if (ctx.window !== "turn.master" && ctx.window !== "turn.unlock") return [];
      return [{
        id: `ability:${spec.name}:${entry.card.id}:burn`,
        kind: "useAbility",
        label: `${spec.name}: burn the Edge to burn this card`,
        source: entry.card.id,
        params: {},
      }];
    },
    useAbility(entry, owner, _choice, ops) {
      ops.burnEdge(owner.seat);
      ops.burnPermanent(entry.card.id);
    },
  };
}

/** "Put this card on the chosen / acting vampire." */
function attachTo(
  eligible: (m: MinionState) => boolean,
  label: (m: MinionState) => string,
): (spec: CardSpec) => CardHandler {
  return (spec) =>
    referendum(spec, {
      terms(_caller, _calling, state) {
        return vampiresInPlay(state).filter(eligible).map((m) => minionTerm(m, label(m)));
      },
      apply(frame, ops) {
        const m = findMinion(ops.state, frame.terms["minion"] ?? "");
        if (m && eligible(m)) attachReferendumCard(spec, frame, ops, m);
      },
    });
}

function politicalFlux(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms: () =>
      Array.from({ length: 12 }, (_, i) => String(i + 1)).map((n) => ({
        key: n,
        label: `The next predator to oust earns ${n} pool`,
        params: { amount: n },
      })),
    apply(frame, ops) {
      const amount = Number(frame.terms["amount"] ?? "0");
      if (amount > 0) ops.emit({ type: "OustRewardSet", amount });
    },
  });
}

function overseer(spec: CardSpec): CardHandler {
  return referendum(spec, {
    terms: () => NO_TERMS,
    setup(frame) {
      // "Each Guruhi gets one additional vote. Any votes or ballots any
      // magaji cast in favor of this referendum are ignored."
      frame.extraVotes = [...(frame.extraVotes ?? []), { clan: "Guruhi", amount: 1 }];
      frame.ignoreForTitle = "magaji";
    },
    apply(frame, ops) {
      const m = frame.callingMinion ? findMinion(ops.state, frame.callingMinion) : null;
      if (!m) return;
      if (attachReferendumCard(spec, frame, ops, m, ["title"]) === null) return;
      ops.emit({ type: "TitleGranted", minion: m.id, title: "magaji" });
    },
  });
}

/** In play: every vampire below capacity 4 is locked and stays that way, until
 *  the card burns in its controller's next master phase. */
function snipeHunt(spec: CardSpec): CardHandler {
  return {
    ...compileSpec(spec),
    onEnterPlay(_entry, _owner, ops) {
      for (const m of vampiresInPlay(ops.state)) {
        if (capacityOf(m) < 4 && !m.locked) ops.emit({ type: "MinionLocked", minion: m.id });
      }
    },
    onMasterPhase(entry, owner, seat, ops) {
      if (seat === (entry.controller ?? owner.seat)) ops.burnPermanent(entry.card.id);
    },
  };
}

function watchtowerGreatestFall(spec: CardSpec): CardHandler {
  const base = referendum(spec, {
    terms: () => NO_TERMS,
    setup(frame, state) {
      // "In this referendum, each ready Seraph gets 2 additional votes."
      frame.extraVotes = [
        ...(frame.extraVotes ?? []),
        ...vampiresInPlay(state).filter((m) => isReady(m) && isSeraph(m)).map((m) => ({ minion: m.id, amount: 2 })),
      ];
    },
    apply(frame, ops) {
      if (!frame.cardInstanceId) return;
      ops.putPermanentInPlay({
        card: { id: frame.cardInstanceId, name: spec.name },
        seat: frame.caller,
        attachTo: null,
        statics: {},
        tags: [spec.name, "watchtower"],
      });
    },
  });
  return {
    ...base,
    onAnyEnterPlay(entry, _owner, info, ops) {
      if (info.cardId === entry.card.id) return;
      const arrived = [
        ...ops.state.seats.flatMap((s) => s.permanents),
        ...minionsInPlay(ops.state).flatMap((m) => m.attached),
      ].find((p) => p.card.id === info.cardId);
      if (arrived?.tags.includes("watchtower")) ops.burnPermanent(entry.card.id);
    },
    abilityOptions(entry, owner, ctx) {
      if (entry.locked || ctx.seat !== owner.seat || ctx.combat) return [];
      const seat = getSeat(ctx.state, ctx.seat);
      const targets = [
        ...seat.minions.filter((m) => isReady(m) && m.sect === "sabbat" && m.blood < capacityOf(m)),
        ...seat.uncontrolled.filter((u) => u.card.sect === "sabbat" && uncontrolledCanTakeCounters(u)).map((u) => u.card),
      ];
      return targets.map((m) => ({
        id: `ability:${spec.name}:${entry.card.id}:feed:${m.id}`,
        kind: "useAbility" as const,
        label: `${spec.name}: 1 blood to ${m.name}`,
        source: entry.card.id,
        params: { minion: m.id },
      }));
    },
    useAbility(entry, owner, choice, ops) {
      const id = choice.params["minion"] ?? "";
      ops.emit({ type: "PermanentLocked", cardId: entry.card.id });
      if (getSeat(ops.state, owner.seat).uncontrolled.some((u) => u.card.id === id)) {
        ops.emit({ type: "UncontrolledBloodAdded", seat: owner.seat, minion: id, amount: 1 });
      } else if (findMinion(ops.state, id)) {
        ops.emit({ type: "BloodGained", minion: id, amount: 1 });
      }
    },
  };
}

function sweeper(spec: CardSpec): CardHandler {
  const base = attachTo(
    (m) => isReady(m) && m.sect === "anarch",
    (m) => `${m.name} (${m.controller}) sweeps the libraries`,
  )(spec);
  return {
    ...base,
    abilityOptions(entry, owner, ctx) {
      if (ctx.window !== "turn.unlock" || ctx.seat !== ctx.turnSeat || entry.usedThisPhase) return [];
      const bearer = owner.minion ? findMinion(ctx.state, owner.minion) : null;
      if (!bearer || !isReady(bearer) || ctx.seat !== bearer.controller) return [];
      return [{
        id: `ability:${spec.name}:${entry.card.id}:look`,
        kind: "useAbility",
        label: `${spec.name}: look at the top card of each library`,
        source: entry.card.id,
        params: {},
      }];
    },
    useAbility(entry, owner, _choice, ops) {
      entry.usedThisPhase = true;
      // The look is a question only the looker is asked: the cards are named
      // in the answer, and nowhere else.
      ops.raiseChoice({
        seat: owner.seat,
        cardName: spec.name,
        cardId: entry.card.id,
        key: "swept",
        optional: false,
      });
    },
    choiceOptions(frame, state) {
      const seen = standing(state).map((id) => `${id}: ${getSeat(state, id).library[0]?.name ?? "empty"}`);
      return [{
        id: `choice:${spec.name}:${frame.cardId}:swept:ok`,
        kind: "answerChoice",
        label: `Top cards — ${seen.join("; ")}`,
        params: {},
      }];
    },
    applyChoice() {},
  };
}

const BUILDERS: Array<[name: string, build: (spec: CardSpec) => CardHandler]> = [
  ["Hierophant", attachTo((m) => m.clan === "Ministry", (m) => `${m.name} (${m.controller}) becomes Hierophant`)],
  ["Political Flux", politicalFlux],
  ["Overseer", overseer],
  ["Snipe Hunt", snipeHunt],
  ["Watchtower: Greatest Fall", watchtowerGreatestFall],
  ["Sweeper", sweeper],
  ["Giovanni Acceptance", acceptance("Giovanni")],
  ["Invitation Accepted", acceptance("Ministry")],
  ["Ravnos Acceptance", acceptance("Ravnos")],
  ["Revocation of Tyre", acceptance("Banu Haqim")],
  ["Confiscation", confiscation],
  ["The Secret Must Be Kept", secretMustBeKept],
  ["Patsy", patsy],
  ["The Peace of Khetamon", peaceOfKhetamon],
  ["Seraph", seraph],
  ["Hand Intervention", handIntervention],
  ["Crusade: Aragon", crusadeAragon],
  ["Honor the Elders", honorTheElders],
  ["Justicar Retribution", justicarRetribution],
  ["Benefit Performance", benefitPerformance],
  ["Might of the Camarilla", mightOfTheCamarilla],
  ["Finding the Path", findingThePath],
  ["Code of Milan Suspended", codeOfMilanSuspended],
  ["Lily Prelude", lilyPrelude],
  ["Protect Thine Own", protectThineOwn],
  ["Auto-da-fé", autoDaFe],
  ["Wrath of the Inner Circle", wrathOfTheInnerCircle],
  ["Sabbat Inquisitor", sabbatInquisitor],
];

export function referendumHandlers(specByName: (name: string) => CardSpec): CardHandler[] {
  return BUILDERS.map(([name, build]) => build(specByName(name)));
}
