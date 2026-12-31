/**
 * THE FAST PROJECTION IS THE OLD PROJECTION (openspec siec-wartosci-v2, V1, task 2.5).
 *
 * `redactFor` now reuses the masked log prefix it built at earlier decisions and a
 * shared collator, and the game loops build the view from one masked state. None
 * of that may change a single field. The implementations as they were before the
 * change are kept here VERBATIM (`oldRedactFor`, `oldViewFor`) and compared, deeply
 * and strictly, at decisions of seeded real games — with open deck lists off and on.
 */

import { describe, expect, it } from "vitest";
import { forcedChoice, redactFor, strikeView, viewFor, viewFromMasked, type PlayerView } from "../../src/engine/agent.ts";
import { combatStrikeStrength, currentBleed, currentIntercept, currentStealth, openHandsFor } from "../../src/engine/derived.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { GameState, MinionState, PermanentInPlay, SeatId } from "../../src/engine/state.ts";
import { currentAction, resolvePerSeat } from "../../src/engine/state.ts";
import { agentsFor, registry, table } from "../ai/value/helpers.ts";

// ---------------------------------------------------------------- the old code, verbatim
const FACE_DOWN = "";
function isFaceDown(m: { name: string }): boolean {
  return m.name === FACE_DOWN;
}
function faceDownMinion(m: MinionState): MinionState {
  return {
    id: m.id, controller: m.controller, name: FACE_DOWN, kind: "vampire", blood: 0, capacity: 0, strength: 0, bleedAmount: 0,
    locked: false, awake: false, inTorpor: false, disciplines: {}, bledThisTurn: false, calledPoliticalThisTurn: false,
    clan: null, sect: null, title: null, cannotActThisTurn: false, playedSinceUnlock: [], attached: [],
  };
}
function maskStore(p: PermanentInPlay, mine: boolean): PermanentInPlay {
  if (!p.stored || p.storedFaceUp || mine) return { ...p };
  return { ...p, stored: p.stored.map((c) => ({ ...c, name: FACE_DOWN })) };
}
function oldRedactFor(state: GameState, seat: SeatId): GameState {
  const openHands = openHandsFor(state, seat);
  const known = new Set(state.knowledge?.[seat] ?? []);
  return {
    ...state,
    eventLog: state.eventLog.map((ev) =>
      ev.type === "CardBuried" && ev.seat !== seat
        ? { ...ev, cardId: "", name: FACE_DOWN }
        : ev.type === "CardPlacedOnLibraryTop" && ev.seat !== seat
          ? { ...ev, cardId: "" }
          : ev,
    ),
    commandLog: state.commandLog.map((cmd) =>
      cmd.seat !== seat &&
      (/^ability:Nehemiah \(G4\):.*:bury:/.test(cmd.option) ||
       /^choice:(?:Nehemiah \(G4\)|Heart of Nizchetus):.*:bury:/.test(cmd.option) ||
       /^choice:Hourglass of the Mind:.*:top:/.test(cmd.option))
        ? { ...cmd, option: "[hidden card selection]" }
        : cmd,
    ),
    seats: state.seats.map((seatState) => {
      const mine = seatState.id === seat;
      const { deckList, ...s } = seatState;
      const handOpen = mine || openHands.includes(s.id);
      return {
        ...s,
        library: s.library.map((c) => ({ ...c, name: FACE_DOWN })),
        crypt: s.crypt.map(faceDownMinion),
        ...((mine || state.openDecklists === true) && deckList
          ? {
              deckList:
                state.openDecklists === true
                  ? { ...deckList, crypt: [...deckList.crypt].sort((a, b) => a.localeCompare(b)) }
                  : deckList,
            }
          : {}),
        ...(mine
          ? {
              ownPiles: {
                library: s.library.map((c) => c.name).sort((a, b) => a.localeCompare(b)),
                crypt: s.crypt.map((c) => c.name).sort((a, b) => a.localeCompare(b)),
              },
            }
          : {}),
        hand: handOpen
          ? s.hand.map((c) => ({ ...c }))
          : s.hand.map((c) => (known.has(c.id) ? { ...c } : { ...c, name: FACE_DOWN })),
        uncontrolled: s.uncontrolled.map((u) => ({ card: mine ? { ...u.card } : faceDownMinion(u.card), counters: u.counters })),
        minions: s.minions.map((m) => ({ ...m, attached: m.attached.map((p) => maskStore(p, mine)) })),
        permanents: s.permanents.map((p) => maskStore(p, mine)),
      };
    }),
  };
}
function oldViewFor(state: GameState, seat: SeatId): PlayerView {
  const redacted = oldRedactFor(state, seat);
  // The political action waiting under its own referendum is not "the action" (docs/referendum-in-action-design.md).
  const af = currentAction(state) ?? undefined;
  const action =
    af && af.kind === "action"
      ? {
          actionId: af.actionId, kind: af.actionKind, acting: af.acting, actingSeat: af.actingSeat, target: af.target,
          ...(af.targetSeats ? { targetSeats: [...af.targetSeats] } : {}),
          directed: af.directed, stealth: currentStealth(state, af.actionId), cardName: af.card?.instance.name ?? null,
          political: af.political === true,
          ...(af.actionKind === "bleed" ? { bleed: currentBleed(state, af) } : {}),
          intercept: Object.fromEntries((state.seats.find((s) => s.id === seat)?.minions ?? []).map((m) => [m.id, currentIntercept(state, af.actionId, m.id)])),
          blockedBy: af.blockedBy,
          // Added to both projections together (v0.15.32, docs/value-search-bot-design.md §7): the blocking step
          // and who declined. Not part of the speed change this file guards; kept here so the two still match.
          ...(af.step !== undefined ? { step: af.step } : {}),
          ...(af.declinedBlocks ? { declinedBlocks: [...af.declinedBlocks] } : {}),
        }
      : null;
  const cf = [...state.frames].reverse().find((f) => f.kind === "combat");
  const combat =
    cf && cf.kind === "combat"
      ? {
          round: cf.round, step: cf.step, range: cf.range, acting: cf.acting, actingSeat: cf.actingSeat, opposing: cf.opposing,
          opposingSeat: cf.opposingSeat,
          side: cf.actingSeat === seat ? ("acting" as const) : cf.opposingSeat === seat ? ("opposing" as const) : null,
          opponent: cf.actingSeat === seat ? cf.opposing : cf.opposingSeat === seat ? cf.acting : null,
          fromBlock: cf.fromBlock,
          // Added to both projections together (v0.15.33, docs/value-search-bot-design.md §9): the fight's
          // public numbers. Not part of the speed change this file guards; kept so the two still match.
          strength: { acting: combatStrikeStrength(state, cf, "acting"), opposing: combatStrikeStrength(state, cf, "opposing") },
          strikes: {
            acting: strikeView(cf.strikes?.acting ?? null, combatStrikeStrength(state, cf, "acting")),
            opposing: strikeView(cf.strikes?.opposing ?? null, combatStrikeStrength(state, cf, "opposing")),
          },
          pendingDamage: (cf.pendingDamage ?? []).map((d) => ({
            minion: d.minion, amount: d.amount, aggravated: d.aggravated, fromStrike: d.fromStrike === true,
          })),
          bloodLost: { acting: cf.bloodLostThisRound?.acting ?? 0, opposing: cf.bloodLostThisRound?.opposing ?? 0 },
        }
      : null;
  const rf = [...state.frames].reverse().find((f) => f.kind === "referendum");
  const referendum =
    rf && rf.kind === "referendum"
      ? {
          caller: rf.caller, cardName: rf.cardName, variant: rf.variant, callingMinion: rf.callingMinion, step: rf.step,
          terms: { ...rf.terms },
          votesFor: rf.votes.filter((v) => v.inFavor).reduce((n, v) => n + v.count, 0),
          votesAgainst: rf.votes.filter((v) => !v.inFavor).reduce((n, v) => n + v.count, 0),
          usedSources: [...rf.usedSources], bloodHuntTarget: rf.bloodHuntTarget,
          ...(rf.effectKind ? { effectKind: rf.effectKind } : {}),
          ...(rf.seatMap ? { perSeat: resolvePerSeat(rf.terms, rf.seatMap) } : {}),
        }
      : null;
  const openHands = openHandsFor(state, seat);
  const top = state.frames[state.frames.length - 1];
  const pendingCard =
    top?.kind === "cardPlay" && !top.canceled
      ? { name: top.card.name, seat: top.seat, minion: top.minion, isMaster: top.isMaster, isEvent: top.isEvent === true }
      : null;
  return {
    you: seat,
    edge: redacted.edge,
    seats: redacted.seats.map((s) => ({
      id: s.id, pool: s.pool, ousted: s.ousted, victoryPoints: s.victoryPoints, minions: s.minions, permanents: s.permanents,
      hand: s.id === seat || openHands.includes(s.id) ? s.hand : { count: s.hand.length, known: s.hand.filter((c) => !isFaceDown(c)) },
      uncontrolled: s.uncontrolled.map((u) => ({ card: isFaceDown(u.card) ? null : u.card, counters: u.counters })),
      libraryCount: s.library.length, cryptCount: s.crypt.length, ashHeap: [...(s.ashHeap ?? [])],
      ...(s.deckList ? { deckList: s.deckList } : {}),
    })),
    ...(action ? { action } : {}),
    ...(combat ? { combat } : {}),
    ...(pendingCard ? { pendingCard } : {}),
    ...(referendum ? { referendum } : {}),
    ...(state.knowledge?.[seat] ? { knowledge: [...state.knowledge[seat]] } : {}),
  };
}
// ---------------------------------------------------------------- end of the old code

/** Play a seeded game; at every `every`-th decision compare both projections for every seat. */
function compareGame(seed: number, opts: { openDecklists?: boolean; every: number; maxTurns: number }): { compared: number; decisions: number } {
  const engine = new VtesEngine(table(seed, { maxTurns: opts.maxTurns, ...(opts.openDecklists ? { openDecklists: true } : {}) }), registry);
  const players = agentsFor(seed);
  let compared = 0;
  let n = 0;
  for (; n < 6000; n++) {
    const dp = engine.decision();
    if (!dp) break;
    if (n % opts.every === 0) {
      for (const s of engine.state.seats) {
        const fresh = redactFor(engine.state, s.id);
        expect(fresh).toStrictEqual(oldRedactFor(engine.state, s.id));
        // A second call reads the cached log prefix: still the same.
        expect(redactFor(engine.state, s.id)).toStrictEqual(fresh);
        expect(viewFor(engine.state, s.id)).toStrictEqual(oldViewFor(engine.state, s.id));
        expect(viewFromMasked(engine.state, fresh, s.id)).toStrictEqual(oldViewFor(engine.state, s.id));
        compared++;
      }
    }
    const masked = redactFor(engine.state, dp.seat);
    engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFromMasked(engine.state, masked, dp.seat), masked));
  }
  return { compared, decisions: n };
}

describe("the fast projection equals the old one on real games (siec-wartosci-v2, V1)", () => {
  it("is deeply equal at decisions of seeded games, open deck lists off", () => {
    let compared = 0;
    for (const seed of [3, 41]) compared += compareGame(seed, { every: 9, maxTurns: 40 }).compared;
    expect(compared).toBeGreaterThan(500);
  }, 300_000);

  it("is deeply equal with open deck lists on (the sorted crypt list)", () => {
    const r = compareGame(8, { openDecklists: true, every: 9, maxTurns: 40 });
    expect(r.compared).toBeGreaterThan(200);
  }, 300_000);

  it("returns logs the caller may write to without touching the next answer", () => {
    const engine = new VtesEngine(table(5, { maxTurns: 20 }), registry);
    const players = agentsFor(5);
    for (let i = 0; i < 400; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
    }
    const a = redactFor(engine.state, "A");
    const len = a.eventLog.length;
    a.eventLog.push(a.eventLog[0]!);
    a.commandLog.length = 0;
    const b = redactFor(engine.state, "A");
    expect(b.eventLog.length).toBe(len);
    expect(b.commandLog.length).toBe(engine.state.commandLog.length);
    expect(b).toStrictEqual(oldRedactFor(engine.state, "A"));
  }, 120_000);

  it("re-derives the masked logs when the log is a different array or shrank (a replay, a clone)", () => {
    const engine = new VtesEngine(table(6, { maxTurns: 20 }), registry);
    const players = agentsFor(6);
    for (let i = 0; i < 300; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
    }
    redactFor(engine.state, "B");
    const clone = structuredClone(engine.state);
    clone.eventLog.length = Math.floor(clone.eventLog.length / 2);
    expect(redactFor(clone, "B")).toStrictEqual(oldRedactFor(clone, "B"));
    // The same array, truncated in place and grown again with other entries.
    const st = engine.state;
    const keep = st.eventLog.length;
    const tail = st.eventLog.splice(keep - 5, 5);
    st.eventLog.push(...tail.map((e) => ({ ...e })));
    expect(redactFor(st, "B")).toStrictEqual(oldRedactFor(st, "B"));
  }, 120_000);
});

describe("single-option decisions (siec-wartosci-v2, V1)", () => {
  it("are skipped only for agents that declare they need nothing", () => {
    const players = agentsFor(3);
    const one = [{ id: "pass", kind: "pass" as const, label: "Pass" }];
    for (const a of Object.values(players)) {
      expect(forcedChoice(a, one)).toBe(a.singleOptionPure === true ? "pass" : null);
    }
    expect(forcedChoice({ decide: () => "pass" }, one)).toBeNull();
    expect(forcedChoice({ decide: () => "pass", singleOptionPure: true }, [...one, { id: "end", kind: "endMinionPhase" as const, label: "End" }])).toBeNull();
  });
});

describe("the single-option skip changes no game (siec-wartosci-v2, V1)", () => {
  it("plays identical command logs and samples with the skip and with every decision asked", async () => {
    const { playValueGame } = await import("../../src/ai/value/selfplay-game.ts");
    const { registryVocabulary } = await import("../../src/ai/value/registry-vocab.ts");
    const asked = (seed: number) => {
      const players = agentsFor(seed);
      // The same bots behind a wrapper that hides `singleOptionPure`: every decision goes to the bot.
      return Object.fromEntries(Object.entries(players).map(([s, a]) => [s, { decide: a.decide.bind(a) }]));
    };
    let skipped = 0;
    for (const seed of [12, 13]) {
      const play = (agents: ReturnType<typeof asked>) =>
        playValueGame({ index: seed, seed, state: table(seed, { maxTurns: 40 }), agents, registry, vocab: registryVocabulary() });
      const skip = play(agentsFor(seed));
      const full = play(asked(seed));
      expect(skip.error).toBeUndefined();
      expect(full.decisions).toBe(skip.decisions);
      expect(JSON.stringify(full.commands)).toBe(JSON.stringify(skip.commands));
      expect(JSON.stringify(full.samples)).toBe(JSON.stringify(skip.samples));
      skipped += Object.values(agentsFor(seed)).filter((a) => a.singleOptionPure === true).length;
    }
    // The fixture must contain agents the skip applies to, or this test proves nothing.
    expect(skipped).toBeGreaterThan(0);
  }, 300_000);
});
