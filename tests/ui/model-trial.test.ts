import { beforeAll, describe, expect, it } from "vitest";
import { openHandsFor } from "../../src/engine/derived.ts";
import type { GameState } from "../../src/engine/state.ts";
import { llmFailure } from "../../src/ai/llm-types.ts";
import {
  estimateFromStore, estimateRun, missingDeals, runTrial, trialDeal, trialDealState, trialDealsVersion, trialPrecons,
  type TrialEvent, type TrialRunResult,
} from "../../src/ui/model-trial.ts";
import { TRIAL_MAX_CHOICES, modelStore, parseStore, playedGames, type TrialPlayed, type TrialStore } from "../../src/ui/model-trial-store.ts";
import { trialReport } from "../../src/ui/model-trial-report.ts";
import { TRAINING_SEATS } from "../../src/ui/training-games.ts";
import { MODEL, balancedStub, failedAnswer, memoryStorage, played, replayStub, storeWithReference, text } from "./model-trial-helpers.ts";

const SEED = 7;
const stripTimes = (store: TrialStore): unknown => JSON.parse(JSON.stringify(store, (k, v) => (k === "wallMs" ? undefined : v)));

describe("model trial: deals", () => {
  it("draws five distinct published precons, the same table for the same two numbers anywhere", () => {
    expect(trialDeal(SEED, 3)).toEqual(trialDeal(SEED, 3));
    expect(trialDeal(SEED, 3)).not.toEqual(trialDeal(SEED + 1, 3));
    expect(trialDeal(SEED, 3).seed).not.toBe(trialDeal(SEED, 4).seed);
    const pool = trialPrecons();
    expect(pool.length).toBeGreaterThanOrEqual(10);
    // tournament-winner lists are not precons
    expect(pool.some((p) => p.set.startsWith("🏆"))).toBe(false);
    const names = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const deal = trialDeal(SEED, i);
      expect(new Set(deal.precons.map((p) => `${p.set}|${p.name}`)).size).toBe(5);
      for (const p of deal.precons) names.add(`${p.set}|${p.name}`);
    }
    // negative control for "random": a hundred deals use more than one table's worth of decks
    expect(names.size).toBeGreaterThan(10);
  });

  it("rotates the seat under test: each seat twice in every 10 deals, 20 times in 100", () => {
    const count = (from: number, to: number): Map<string, number> => {
      const seats = new Map<string, number>();
      for (let i = from; i < to; i++) seats.set(trialDeal(SEED, i).seat, (seats.get(trialDeal(SEED, i).seat) ?? 0) + 1);
      return seats;
    };
    for (let block = 0; block < 10; block++) {
      const seats = count(block * 10, block * 10 + 10);
      expect([...seats.keys()].sort()).toEqual([...TRAINING_SEATS].sort());
      expect([...seats.values()]).toEqual([2, 2, 2, 2, 2]);
    }
    expect([...count(0, 100).values()]).toEqual([20, 20, 20, 20, 20]);
    // negative control: seven deals do not hit every seat equally
    expect(new Set(count(0, 7).values()).size).toBeGreaterThan(1);
  });

  it("starts from the first turn with full decks and a state that is a function of the deal", () => {
    const deal = trialDeal(SEED, 0);
    const a = trialDealState(deal), b = trialDealState(deal);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.seats).toHaveLength(5);
    for (const seat of a.seats) {
      expect(seat.hand).toHaveLength(7);
      expect(seat.library.length).toBeGreaterThanOrEqual(53); // a full deck less its hand (p. 14)
      expect(seat.pool).toBe(30);
      expect(seat.minions).toHaveLength(0);
    }
    expect(JSON.stringify(trialDealState(trialDeal(SEED, 1)))).not.toBe(JSON.stringify(a));
  });
});

// One shared run: Balanced and two stub models that answer as Balanced would, four games at once.
describe("model trial: whole games", () => {
  let run: TrialRunResult;
  let storage = memoryStorage();
  const starts: Array<{ model: string | null; deal: number; json: string }> = [];
  const events: TrialEvent[] = [];
  let boundary: { checked: number; hidden: number; leaks: string[]; prompts: string[] };
  const stub = balancedStub();

  /** Card instances `seat` may not read, from the live state (the rules of information-boundary.test.ts). */
  const hiddenFrom = (state: GameState, seat: string): string[] => {
    const open = openHandsFor(state, seat);
    const known = new Set(state.knowledge?.[seat] ?? []);
    const out: string[] = [];
    for (const s of state.seats) {
      if (s.id !== seat && !open.includes(s.id)) for (const c of s.hand) if (!known.has(c.id)) out.push(c.id);
      for (const c of s.library) out.push(c.id);
      for (const m of s.crypt) out.push(m.id);
      if (s.id !== seat) for (const u of s.uncontrolled) out.push(u.card.id);
    }
    return out;
  };

  beforeAll(async () => {
    const states = new Map<string, GameState>();
    boundary = { checked: 0, hidden: 0, leaks: [], prompts: [] };
    const watched = (ctx: Parameters<typeof stub.factory>[0]) => {
      const inner = stub.factory(ctx);
      return async (req: Parameters<ReturnType<typeof stub.factory>>[0], signal?: AbortSignal) => {
        const state = states.get(`${ctx.model}:${ctx.deal}`)!;
        const hidden = hiddenFrom(state, ctx.seat);
        boundary.checked++;
        boundary.hidden += hidden.length;
        for (const id of hidden) if (req.prompt.includes(`"${id}"`)) boundary.leaks.push(id);
        if (boundary.prompts.length < 3) boundary.prompts.push(req.prompt);
        return inner(req, signal);
      };
    };
    run = await runTrial({ models: [MODEL, "stub/second"], deals: 2, seed: SEED, parallel: 4 }, {
      transport: watched, storage,
      onEvent: (e) => events.push(e),
      onGameStart: (info) => { states.set(`${info.model}:${info.deal}`, info.state); starts.push({ model: info.model, deal: info.deal, json: JSON.stringify(info.state) }); },
    });
  }, 240_000);

  it("plays the reference and every model on the same deals, from identical starting states", () => {
    expect(Object.keys(run.store.reference).sort()).toEqual(["0", "1"]);
    for (const m of [MODEL, "stub/second"]) expect(Object.keys(run.store.models[m]!.games).sort()).toEqual(["0", "1"]);
    // 2 reference games + 2 per model = 6 games, as "100 reference and 100 per model" scales
    expect(starts).toHaveLength(6);
    for (const deal of [0, 1]) {
      const of = starts.filter((s) => s.deal === deal);
      expect(of.map((s) => s.model).sort()).toEqual([MODEL, "stub/second", null].sort());
      expect(new Set(of.map((s) => s.json)).size).toBe(1);
    }
    // negative control: different deals start differently
    expect(starts.find((s) => s.deal === 0)!.json).not.toBe(starts.find((s) => s.deal === 1)!.json);
    // the seat under test is the same for the reference and every model, and rotates
    for (const deal of [0, 1]) {
      const seats = new Set([run.store.reference[deal]!.seat, ...[MODEL, "stub/second"].map((m) => run.store.models[m]!.games[deal]!.seat)]);
      expect([...seats]).toEqual([trialDeal(SEED, deal).seat]);
    }
    expect(trialDeal(SEED, 0).seat).not.toBe(trialDeal(SEED, 1).seat);
  });

  it("scores a stub that always answers as Balanced would at exactly 0 VP difference", () => {
    const report = trialReport(run.store, { deals: 2 });
    for (const row of report.models) {
      expect(row.vp).toMatchObject({ n: 2, mean: 0, margin: 0 });
      expect(row.blunders).toMatchObject({ n: 2, mean: 0 });
      expect(row.replaced).toBe(0);
    }
    for (const deal of [0, 1]) {
      const ref = run.store.reference[deal] as TrialPlayed;
      const mine = run.store.models[MODEL]!.games[deal] as TrialPlayed;
      expect(mine).toMatchObject({ status: "done", vp: ref.vp, win: ref.win, choices: ref.choices, blunders: ref.blunders, suspicious: ref.suspicious });
    }
    // negative control: the measurement can come out other than 0: a model that differs from Balanced is not scored 0 (see the weak-start and report tests)
    expect(report.models[0]!.verdict).toBe("kept");
    expect(report.models[0]!.note).toMatch(/Too few finished games/);
  });

  it("asks the model at every choice with more than one option, and only then", () => {
    const g = run.store.models[MODEL]!.games[0] as TrialPlayed;
    expect(g.asked).toBeGreaterThan(30);
    // forced decisions are not requests: every request is a decision of the seat with several options
    expect(g.asked).toBeLessThanOrEqual(g.choices);
    expect(g.asked).toBeGreaterThan(g.choices * 0.5);
    expect(g.usage.length).toBe(1);
    expect(g.usage[0]).toMatchObject({ kind: "direct", role: "strategist", model: MODEL, requests: g.asked, failures: 0 });
  });

  it("gives the model only what its seat may see (with a positive control)", () => {
    expect(boundary.checked).toBeGreaterThan(100);
    expect(boundary.hidden).toBeGreaterThan(boundary.checked * 50); // there was something hidden to leak
    expect(boundary.leaks).toEqual([]);
    // positive control: the same check does flag a prompt that holds an opponent's hand card
    const state = trialDealState(trialDeal(SEED, 0));
    const seat = trialDeal(SEED, 0).seat;
    const opponentCard = state.seats.find((s) => s.id !== seat)!.hand[0]!;
    expect(hiddenFrom(state, seat)).toContain(opponentCard.id);
    expect(`${boundary.prompts[0]} {"id":"${opponentCard.id}"}`.includes(`"${opponentCard.id}"`)).toBe(true);
    expect(boundary.prompts[0]!.includes(`"${opponentCard.id}"`)).toBe(false);
    // and the prompt does carry the seat's own hand by the same instance ids, so the check looks at the right format
    const own = state.seats.find((s) => s.id === seat)!.hand[0]!;
    expect(boundary.prompts[0]!.includes(`"${own.id}"`)).toBe(true);
  });

  it("stores each finished game as it ends and tells the progress", () => {
    const games = events.filter((e) => e.type === "game" && e.model === MODEL);
    expect(games).toHaveLength(2);
    expect(games.at(-1)).toMatchObject({ outcome: "done", finished: 2, total: 2, failed: 0 });
    expect(storage.saves).toBeGreaterThanOrEqual(6);
    expect(parseStore(storage.text, SEED, trialDealsVersion())).not.toBeNull();
    // a store of another seed or of other deals is not this trial's
    expect(parseStore(storage.text, SEED + 1, trialDealsVersion())).toBeNull();
    expect(parseStore(storage.text, SEED, "other")).toBeNull();
    expect(parseStore("not json", SEED, trialDealsVersion())).toBeNull();
  });

  it("gives the same results whether games run one by one or four at once", async () => {
    const serial = await runTrial({ models: [MODEL], deals: 2, seed: SEED, parallel: 1 }, { transport: balancedStub().factory, storage: memoryStorage() });
    const parallel = JSON.parse(JSON.stringify(run.store)) as TrialStore;
    parallel.order = [MODEL];
    delete parallel.models["stub/second"];
    expect(stripTimes(serial.store)).toEqual(stripTimes(parallel));
  }, 120_000);

  it("extends a finished trial by playing only the new deals", async () => {
    const before = starts.length;
    const second = balancedStub();
    const begun: Array<[string | null, number]> = [];
    const extended = await runTrial({ models: [MODEL], deals: 3, seed: SEED, parallel: 2 }, {
      transport: second.factory, storage, onGameStart: (i) => begun.push([i.model, i.deal]),
    });
    expect(starts.length).toBe(before);
    expect(begun.sort()).toEqual([[MODEL, 2], [null, 2]].sort());
    expect(new Set(second.requests.map((r) => r.deal))).toEqual(new Set([2]));
    expect(Object.keys(extended.store.reference).sort()).toEqual(["0", "1", "2"]);
    // the games already played are kept untouched, and the other model's too
    expect(extended.store.models[MODEL]!.games[0]).toEqual(run.store.models[MODEL]!.games[0]);
    expect(Object.keys(extended.store.models["stub/second"]!.games).sort()).toEqual(["0", "1"]);
    // nothing new to play: a third call plays nothing at all
    const none: unknown[] = [];
    await runTrial({ models: [MODEL], deals: 3, seed: SEED }, { transport: second.factory, storage, onGameStart: (i) => none.push(i) });
    expect(none).toEqual([]);
  }, 120_000);
});

describe("model trial: a failed request, a cancel, a reload", () => {
  let whole: TrialPlayed;
  let afterFailure: string;
  let failingPrompt = "";
  let resumedFirstPrompt = "";
  let resumedRequests = 0;
  let resumed: TrialRunResult;
  let failed: TrialRunResult;
  const FAIL_AT = 20;
  let version = "";

  beforeAll(async () => {
    version = trialDealsVersion();
    // the uninterrupted game, for comparison
    const baseline = await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: replayStub().factory, storage: memoryStorage(text(storeWithReference(SEED, version, 1))) });
    whole = baseline.store.models[MODEL]!.games[0] as TrialPlayed;

    // the provider stops answering at request 20 of the game
    const storage = memoryStorage(text(storeWithReference(SEED, version, 1)));
    const failing = replayStub((_c, req, n) => { if (n === FAIL_AT - 1) { failingPrompt = req.prompt; return failedAnswer("timeout"); } return undefined; });
    failed = await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: failing.factory, storage });
    afterFailure = storage.text!;

    // resume: the same storage, a working provider
    const working = replayStub((_c, req, n) => { if (n === 0) resumedFirstPrompt = req.prompt; return undefined; });
    resumed = await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: working.factory, storage });
    resumedRequests = working.requests.length;
  }, 240_000);

  it("never scores a game with a failed request: it is set aside and counted", () => {
    const ms = failed.store.models[MODEL]!;
    expect(ms.games[0]).toBeUndefined();
    expect(ms.partial[0]).toMatchObject({ state: "failed", reason: "The provider did not answer in time." });
    const report = trialReport(failed.store, { deals: 1 });
    const row = report.models[0]!;
    expect(row).toMatchObject({ played: 0, failedGames: 1, failedRequests: 1, retries: 3, meanVp: null });
    expect(row.vp).toBeNull();
    expect(row.verdict).toBe("pending"); // one game says nothing yet
    // Balanced never finished it under the model's name
    expect(playedGames(failed.store.models[MODEL]!.games).size).toBe(0);
  });

  it("keeps the seat's answers so far, and resume replays them with no request", () => {
    const stored = failed.store.models[MODEL]!.partial[0]!;
    expect(stored.answers).toHaveLength(FAIL_AT - 1);
    // the game went on from the decision that failed: only the missing requests were sent
    expect(resumedRequests).toBe(whole.asked - (FAIL_AT - 1));
    expect(resumed.store.models[MODEL]!.partial[0]).toBeUndefined();
  });

  it("plays the same game: the short memory and the counters come back the same", () => {
    // the prompt carries the bot's recent choices, so equal prompts mean equal memory
    expect(resumedFirstPrompt).not.toBe("");
    expect(resumedFirstPrompt).toBe(failingPrompt);
    expect(resumedFirstPrompt).toContain('"memory"');
    const game = resumed.store.models[MODEL]!.games[0] as TrialPlayed;
    expect(game).toMatchObject({ status: "done", vp: whole.vp, win: whole.win, ousted: whole.ousted, choices: whole.choices, asked: whole.asked, replaced: whole.replaced, blunders: whole.blunders, suspicious: whole.suspicious });
    // the failed request of the first run stays counted: they were real requests
    const row = trialReport(resumed.store, { deals: 1 }).models[0]!;
    expect(row.failedRequests).toBe(1);
    expect(row.requests).toBe(whole.asked - (FAIL_AT - 1) + FAIL_AT); // the real requests of both runs
    expect(row.played).toBe(1);
  });

  it("drops a stored part that no longer fits, and starts that game again", async () => {
    const store = parseStore(afterFailure, SEED, version)!;
    store.models[MODEL]!.partial[0]!.answers[3] = "no-such-option";
    const events: TrialEvent[] = [];
    const again = replayStub();
    const result = await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: again.factory, storage: memoryStorage(text(store)), onEvent: (e) => events.push(e) });
    expect(events.some((e) => e.type === "replay-dropped")).toBe(true);
    // the whole game was asked again, and it is the same game
    expect(again.requests.length).toBe(whole.asked);
    const game = result.store.models[MODEL]!.games[0] as TrialPlayed;
    expect(game).toMatchObject({ vp: whole.vp, choices: whole.choices, blunders: whole.blunders });
    // the earlier requests (one failed) stay counted; the dropped replay adds none
    expect(trialReport(result.store, { deals: 1 }).models[0]!.failedRequests).toBe(1);
    // negative control: the unchanged store replays without dropping
    const calm: TrialEvent[] = [];
    await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: replayStub().factory, storage: memoryStorage(afterFailure), onEvent: (e) => calm.push(e) });
    expect(calm.some((e) => e.type === "replay-dropped")).toBe(false);
  }, 120_000);

  it("keeps the answers on a cancel, which is not a failure, and goes on from there", async () => {
    const controller = new AbortController();
    const storage = memoryStorage(text(storeWithReference(SEED, version, 1)));
    const stopper = replayStub((ctx, _req, n) => {
      if (n === 14) { controller.abort(); return llmFailure("aborted", ctx.model); }
      return undefined;
    });
    const stopped = await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: stopper.factory, storage, signal: controller.signal });
    expect(stopped.cancelled).toBe(true);
    const partial = stopped.store.models[MODEL]!.partial[0]!;
    expect(partial.state).toBe("cancelled");
    expect(partial.answers).toHaveLength(14);
    const row = trialReport(stopped.store, { deals: 1 }).models[0]!;
    expect(row).toMatchObject({ failedGames: 0, failedRequests: 0 });
    // a reload: the answers come back from storage, and the game is the same game
    const next = replayStub();
    const done = await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: next.factory, storage });
    expect(next.requests.length).toBe(whole.asked - 14);
    expect(done.store.models[MODEL]!.games[0]).toMatchObject({ vp: whole.vp, asked: whole.asked, choices: whole.choices });
  }, 120_000);

  it("saves the answers of a game in progress, so even a crash can resume", async () => {
    const storage = memoryStorage(text(storeWithReference(SEED, version, 1)));
    let snapshotAtRequest = "";
    const watch = replayStub((_c, _r, n) => { if (n === 12) snapshotAtRequest = storage.text!; return undefined; });
    await runTrial({ models: [MODEL], deals: 1, seed: SEED }, { transport: watch.factory, storage });
    const mid = parseStore(snapshotAtRequest, SEED, version)!;
    expect(mid.models[MODEL]!.partial[0]).toMatchObject({ state: "running" });
    expect(mid.models[MODEL]!.partial[0]!.answers.length).toBeGreaterThanOrEqual(10);
  }, 120_000);
});

describe("model trial: limits", () => {
  const version = trialDealsVersion();

  it("sets aside a game that needs more than the cap of model choices, with that reason", async () => {
    expect(TRIAL_MAX_CHOICES).toBe(400);
    const stub = balancedStub();
    const result = await runTrial({ models: [MODEL], deals: 1, seed: SEED, maxChoices: 12 }, { transport: stub.factory, storage: memoryStorage(text(storeWithReference(SEED, version, 1))) });
    const game = result.store.models[MODEL]!.games[0]!;
    expect(game).toMatchObject({ status: "over-cap", asked: 12 });
    expect(stub.requests).toHaveLength(12);
    const row = trialReport(result.store, { deals: 1 }).models[0]!;
    expect(row).toMatchObject({ played: 0, overCap: 1 });
    // not scored, and resume does not play it again
    expect(playedGames(result.store.models[MODEL]!.games).size).toBe(0);
    expect(missingDeals(result.store.models[MODEL]!, 1)).toEqual([]);
    // negative control: a cap above what the game needs leaves it done
    const roomy = await runTrial({ models: [MODEL], deals: 1, seed: SEED, maxChoices: 400 }, { transport: balancedStub().factory, storage: memoryStorage(text(storeWithReference(SEED, version, 1))) });
    expect(roomy.store.models[MODEL]!.games[0]!.status).toBe("done");
  }, 120_000);

  it("stops a model that cannot be relied on after the first 10 deals, and plays no more of it", async () => {
    const storage = memoryStorage(text(storeWithReference(SEED, version, 14)));
    const dead = balancedStub((ctx) => failedAnswer("timeout", ctx.model));
    const events: TrialEvent[] = [];
    const started: number[] = [];
    const result = await runTrial({ models: [MODEL], deals: 14, seed: SEED, parallel: 4 }, { transport: dead.factory, storage, onEvent: (e) => events.push(e), onGameStart: (i) => started.push(i.deal) });
    const ms = result.store.models[MODEL]!;
    expect(ms.stopped?.reason).toMatch(/failure rate is above the limit: a request failed in 10 of 10 games/);
    // exactly the first ten deals count, however many games ran at once
    expect(Object.keys(ms.partial).map(Number).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(Object.keys(ms.games)).toEqual([]);
    expect(events.some((e) => e.type === "stopped")).toBe(true);
    const row = trialReport(result.store, { deals: 14 }).models[0]!;
    expect(row.verdict).toBe("eliminated");
    expect(row.reasons[0]).toMatch(/failure rate/);
    // a second call is a resume: it plays the failed games again and judges again (the provider is still down)
    const again: number[] = [];
    const second = await runTrial({ models: [MODEL], deals: 14, seed: SEED }, { transport: dead.factory, storage, onGameStart: (i) => again.push(i.deal) });
    expect(again.filter((d) => d < 10)).toHaveLength(10);
    expect(second.store.models[MODEL]!.stopped).toBeDefined();
    expect(Object.keys(second.store.models[MODEL]!.partial).map(Number).filter((d) => d >= 10)).toEqual([]);
    // the same stop with one game at a time
    const serial = await runTrial({ models: [MODEL], deals: 14, seed: SEED, parallel: 1 }, { transport: dead.factory, storage: memoryStorage(text(storeWithReference(SEED, version, 14))) });
    expect(stripTimes(serial.store)).toEqual(stripTimes(result.store));
    expect(started.length).toBeGreaterThanOrEqual(10);
  }, 120_000);

  it("resumes a stopped model's failed games first, and judges it again after them", async () => {
    const dead = balancedStub((ctx) => failedAnswer("timeout", ctx.model));
    const storage = memoryStorage(text(storeWithReference(SEED, version, 12)));
    await runTrial({ models: [MODEL], deals: 12, seed: SEED, parallel: 4, maxChoices: 5 }, { transport: dead.factory, storage });
    // ten failed games: stopped. The provider is fixed; resume plays the failed games again (capped here so they end quickly)
    const calm = balancedStub();
    const started: number[] = [];
    const result = await runTrial({ models: [MODEL], deals: 12, seed: SEED, parallel: 4, maxChoices: 5 }, { transport: calm.factory, storage, onGameStart: (i) => started.push(i.deal) });
    // the first ten were replayed (and set aside by the tiny cap: not finished), then judged again
    expect(started.filter((d) => d < 10).length).toBe(10);
    expect(result.store.models[MODEL]!.stopped?.reason).toMatch(/cannot finish its games: 10 of 10 went over/);
    // a game over the cap is not replayed: a third call plays nothing, and the model stays stopped
    const third: number[] = [];
    const last = await runTrial({ models: [MODEL], deals: 12, seed: SEED, maxChoices: 5 }, { transport: calm.factory, storage, onGameStart: (i) => third.push(i.deal) });
    expect(third).toEqual([]);
    expect(last.store.models[MODEL]!.stopped).toBeDefined();
  }, 120_000);

  it("does not stop a reliable model for a weak start: victory points never end it early", async () => {
    const store = storeWithReference(SEED, version, 11, () => 5);
    const ms = modelStore(store, MODEL);
    for (let d = 0; d < 10; d++) ms.games[d] = played(d, { vp: 0, blunders: 1 }); // far below the reference, every game
    const began: number[] = [];
    const result = await runTrial({ models: [MODEL], deals: 11, seed: SEED }, { transport: balancedStub().factory, storage: memoryStorage(text(store)), onGameStart: (i) => began.push(i.deal) });
    expect(result.store.models[MODEL]!.stopped).toBeUndefined();
    expect(began).toEqual([10]); // it went on to play the remaining deal
    expect(result.store.models[MODEL]!.games[10]!.status).toBe("done");
    // only at the end, with 11 paired games and the whole margin below zero, is it eliminated for its victory points
    const row = trialReport(result.store, { deals: 11 }).models[0]!;
    expect(row.verdict).toBe("eliminated");
    expect(row.reasons.join(" ")).toMatch(/fewer victory points/);
  }, 120_000);
});

describe("model trial: the estimate", () => {
  it("is built from measured requests, answer time, parallel games and the request limit", () => {
    // 100 games x 72 requests at 40 s each, 4 at once: 7,200 requests, 20 h by the answers; at 30 per minute 4 h
    const slow = estimateRun({ games: 100, requestsPerGame: 72, meanAnswerMs: 40_000, parallel: 4, rpm: 30 });
    expect(slow.requests).toBe(7200);
    expect(slow.byAnswersMs).toBe(72_000_000);
    expect(slow.byRateMs).toBe(14_400_000);
    expect(slow.totalMs).toBe(slow.byAnswersMs);
    // fast answers: the request limit binds instead
    const fast = estimateRun({ games: 100, requestsPerGame: 72, meanAnswerMs: 2_000, parallel: 4, rpm: 30 });
    expect(fast.totalMs).toBe(fast.byRateMs);
    // more games at once shortens the first, never the second
    expect(estimateRun({ games: 100, requestsPerGame: 72, meanAnswerMs: 40_000, parallel: 8, rpm: 30 }).byAnswersMs).toBe(36_000_000);
    expect(estimateRun({ games: 100, requestsPerGame: 72, meanAnswerMs: 40_000, parallel: 8, rpm: 30 }).byRateMs).toBe(14_400_000);
  });

  it("is read from the games a model has already played, for the games still to play", () => {
    const store = storeWithReference(SEED, "x", 1);
    store.models[MODEL] = { games: { 0: played(0, { asked: 70, usage: [{ kind: "direct", role: "strategist", model: MODEL, requests: 70, failures: 0, retries: 0, fallbacks: 0, answered: 70, latencyMs: 70 * 30_000, tokenReports: 0, promptTokens: 0, completionTokens: 0 }] }) }, partial: {} };
    store.order.push(MODEL);
    const e = estimateFromStore(store, MODEL, 100, 4, 30)!;
    expect(e).toMatchObject({ games: 99, requestsPerGame: 70, meanAnswerMs: 30_000, parallel: 4, rpm: 30 });
    expect(e.requests).toBe(6930);
    // no finished game, no estimate
    expect(estimateFromStore(store, "stub/none", 100, 4, 30)).toBeNull();
    store.models["stub/none"] = { games: {}, partial: {} };
    expect(estimateFromStore(store, "stub/none", 100, 4, 30)).toBeNull();
  });
});

describe("model trial: requests of one run go through one client", () => {
  it("gives every game the transport the factory returns, and passes the trial's deadline and patience on", async () => {
    const seen: Array<{ timeoutMs?: number; patient?: boolean; noBackup?: boolean; model?: string }> = [];
    const stub = balancedStub((_ctx, req) => { seen.push({ ...(req.timeoutMs !== undefined ? { timeoutMs: req.timeoutMs } : {}), ...(req.patient ? { patient: true } : {}), ...(req.noBackup ? { noBackup: true } : {}), ...(req.model ? { model: req.model } : {}) }); return undefined; });
    await runTrial({ models: [MODEL], deals: 1, seed: SEED, maxChoices: 3, deadlineMs: 123_000 }, { transport: stub.factory, storage: memoryStorage(text(storeWithReference(SEED, trialDealsVersion(), 1))) });
    expect(seen).toHaveLength(3);
    for (const s of seen) expect(s).toEqual({ timeoutMs: 123_000, patient: true, noBackup: true, model: MODEL });
    // the default deadline is ten minutes
    const def: number[] = [];
    await runTrial({ models: [MODEL], deals: 1, seed: SEED, maxChoices: 1 }, { transport: balancedStub((_c, req) => { def.push(req.timeoutMs ?? -1); return undefined; }).factory, storage: memoryStorage(text(storeWithReference(SEED, trialDealsVersion(), 1))) });
    expect(def).toEqual([600_000]);
  }, 60_000);
});
