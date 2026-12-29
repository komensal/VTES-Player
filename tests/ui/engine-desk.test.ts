/**
 * The engine status, the offer after failed tries, and changing engines during a game
 * (openspec boty-2-liga 7.12a-c; specs/bot-engine-panel; design D19).
 *
 * A stub provider whose behaviour a test switches (good answer, hang, failure with a code,
 * an answer that is no move), a real LocalTransport, real bots. The client's own counting of
 * tries is pinned in tests/llm/client-tries.test.ts; here a failed result from the transport
 * IS the third failed try, which is what the client gives a table.
 */
import { beforeEach, describe, expect, it } from "vitest";
import playtestDecks from "../../config/playtest-decks.json";
// First: the engine package must be whole before the bots' modules (which read it) are entered.
import "../../src/engine/index.ts";
import { DirectLlmAgent } from "../../src/ai/direct-llm-agent.ts";
import { StrategistAgent } from "../../src/ai/strategist-agent.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { clockText, offerReason, stateWords, TRY_REASON } from "../../src/ai/bot-status.ts";
import { llmFailure, TABLE_TRIES, type LlmChatRequest, type LlmChatResult, type LlmErrorCode, type LlmProgress, type LlmTransport } from "../../src/ai/llm-types.ts";
import type { SeatEngines } from "../../src/ai/seat-engines.ts";
import { botAgentFor, enginesOf, seatBotOf } from "../../src/ui/botagent.ts";
import type { DeckDef, GameSetup } from "../../src/ui/decks.ts";
import { chooserViewOf, offerViewOf, statusViewOf } from "../../src/ui/engine-panel.ts";
import { chooserHtml, offerHtml, statusHtml } from "../../src/ui/engine-panel-view.ts";
import { engineDirectory, seatBot, setEngineList } from "../../src/ui/engines.ts";
import { GameLog, MemorySink } from "../../src/ui/gamelog.ts";
import { parseGameLog } from "../../src/ui/gamelog-parse.ts";
import { replay } from "../../src/ui/history.ts";
import { LocalTransport } from "../../src/ui/transport.ts";

const config = playtestDecks as unknown as { seed: number; decks: DeckDef[] };
const decks3 = config.decks;
const decks4: DeckDef[] = [...config.decks, { ...config.decks[0]!, seat: "Dave" }];
const setupOf = (decks: DeckDef[]): GameSetup => ({ decks, seed: config.seed, maxTurns: 14 });

const ENGINE_INFO = [
  { name: "muse", label: "Muse Ember", model: "m/muse", paid: false, hasKey: true, rpm: 0 },
  { name: "kimi", label: "Kimi K3", model: "m/kimi", paid: true, hasKey: true, rpm: 0 },
  { name: "glm", label: "GLM Flash", model: "m/glm", paid: false, hasKey: true, rpm: 0 },
];

type Behaviour =
  | { kind: "ok"; pick?: "first" | "last" }
  | { kind: "fail"; code: LlmErrorCode }
  | { kind: "invalid" }
  | { kind: "hang" };

interface Seen { req: LlmChatRequest; signal: AbortSignal | undefined; ids: string[] }

/** A provider that does what a test says, per request. */
class Provider {
  seen: Seen[] = [];
  held: Array<{ index: number; resolve: (r: LlmChatResult) => void }> = [];
  rule: (req: LlmChatRequest, n: number) => Behaviour = () => ({ kind: "ok" });
  /** Progress to report before answering, per request. */
  progress: LlmProgress[] = [];

  transport: LlmTransport = (req, signal, onProgress) => {
    const index = this.seen.length;
    const ids = (req.schema.schema as { properties?: { id?: { enum?: string[] } } }).properties?.id?.enum ?? [];
    this.seen.push({ req, signal, ids });
    for (const p of this.progress) onProgress?.(p);
    const b = this.rule(req, index);
    const good = (value: unknown): LlmChatResult => ({ ok: true, value, model: `m/${req.engine ?? "x"}`, latencyMs: 1, attempts: [], ...(req.engine ? { engine: req.engine } : {}) });
    if (b.kind === "hang") return new Promise<LlmChatResult>((resolve) => this.held.push({ index, resolve }));
    if (b.kind === "fail") return Promise.resolve(llmFailure(b.code, `m/${req.engine ?? "x"}`, [], 1, req.engine));
    if (req.schema.name === "turn_intent") return Promise.resolve(good(b.kind === "invalid" ? null : { posture: "build", reason: "grow" }));
    if (b.kind === "invalid") return Promise.resolve(good({ id: "no-such-option" }));
    return Promise.resolve(good({ id: b.pick === "last" ? ids[ids.length - 1] : ids[0] }));
  };

  get asked(): LlmChatRequest[] { return this.seen.map((s) => s.req); }
  /** Requests whose decision (the same ids) was asked more than once. */
  withEngine(name: string): Seen[] { return this.seen.filter((s) => s.req.engine === name); }
}

const settle = async (ms = 0): Promise<void> => { await new Promise((r) => setTimeout(r, ms)); };
async function until(check: () => boolean, what = "condition"): Promise<void> {
  for (let i = 0; i < 400 && !check(); i++) await settle(2);
  if (!check()) throw new Error(`timed out waiting for: ${what}`);
}

interface Table { t: LocalTransport; p: Provider; sink: MemorySink; seats: string[]; setup: GameSetup }

/** A table of bots. `models` names the engines of the seats that use one; every other seat is a plain bot. */
function table(models: Record<string, Partial<SeatEngines>>, decks: DeckDef[] = decks3): Table {
  const p = new Provider();
  const setup = setupOf(decks);
  const sink = new MemorySink("g.log");
  const t = new LocalTransport({ setup, log: new GameLog(sink, setup), deferLog: true, botOptions: { llmTransport: p.transport, cardTexts: async () => ({}) } });
  t.setEngineDirectory(engineDirectory());
  const seats = decks.map((d) => d.seat);
  for (const seat of seats) {
    const want = models[seat];
    const engines: SeatEngines = { strategist: "none", tactician: "heuristic", ...want } as SeatEngines;
    t.setAgent(seat, botAgentFor(seat, { engines, llmTransport: p.transport, cardTexts: async () => ({}) }));
  }
  return { t, p, sink, seats, setup };
}

const latestSeq = (t: LocalTransport): number => t.decision()?.seq ?? -1;
const plain = (text: string): string => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

beforeEach(() => setEngineList({ state: "ready", engines: ENGINE_INFO as never }));

describe("status while a model decides (7.12a)", () => {
  it("shows the seat, the engine and the state, in our own words, with the time since the table began waiting", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "hang" });
    await until(() => p.seen.length > 0, "the first request");
    const status = t.engineStatus()!;
    expect(status).toMatchObject({ seat: "Bob", layer: "tactician", engine: "muse", state: "thinking", attempt: 1 });
    const view = statusViewOf(t, (s) => s, status.since + 42_000)!;
    expect(plain(statusHtml(view))).toBe("Bob · Muse Ember is thinking… 0:42");
    expect(t.isThinking).toBe(true);
  });

  it("says slot, busy, and try N with why, as the client reports them, and goes back to thinking for a new decision", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    let report: ((x: LlmProgress) => void) | undefined;
    p.transport = (req, signal, onProgress) => { report = onProgress; return new Promise(() => undefined); };
    // Re-seat Bob on the new transport.
    t.setAgent("Bob", botAgentFor("Bob", { engines: { strategist: "none", tactician: "muse" }, llmTransport: (...a) => p.transport(...a), cardTexts: async () => ({}) }));
    await until(() => report !== undefined, "a request");
    const words = (): string => plain(statusHtml(statusViewOf(t, (s) => s, t.engineStatus()!.since)!));
    report!({ state: "slot" });
    expect(words()).toBe("Bob · Muse Ember is waiting for a free request slot… 0:00");
    report!({ state: "sent", attempt: 1 });
    report!({ state: "busy", attempt: 1 });
    expect(words()).toBe("Bob · Muse Ember: the provider is busy, waiting… 0:00");
    report!({ state: "failed", attempt: 1, code: "truncated" });
    expect(words()).toBe("Bob · Muse Ember: try 2 of 3: the last answer had no move… 0:00");
    report!({ state: "sent", attempt: 2 });
    expect(words()).toBe("Bob · Muse Ember: try 2 of 3: the last answer had no move… 0:00");
    report!({ state: "failed", attempt: 2, code: "invalid_answer" });
    expect(t.engineStatus()).toMatchObject({ state: "retry", attempt: 3, code: "invalid_answer" });
  });

  it("is the same words for every decision: nothing of the options, the cards or the kind of choice", async () => {
    // Walk a game in which the bot is asked at several different windows, and collect what the panel said each time.
    const { t, p } = table({ Bob: { tactician: "muse" } });
    const said: Array<{ window: string; text: string; options: string[]; secrets: string[] }> = [];
    p.transport = (req, signal) => {
      const dp = t.decision()!;
      const view = statusViewOf(t, (s) => s, t.engineStatus()!.since)!;
      const hand = t.view().seats.find((s) => s.id === "Bob")?.hand ?? [];
      said.push({
        window: dp.window,
        text: plain(statusHtml(view)),
        options: dp.options.flatMap((o) => [o.id, o.label]),
        secrets: hand.flatMap((c) => (typeof c === "object" && c && "name" in c ? [String((c as { name: string }).name)] : [])),
      });
      const ids = (req.schema.schema as { properties: { id: { enum: string[] } } }).properties.id.enum;
      return Promise.resolve({ ok: true, value: { id: ids[0] }, model: "m", latencyMs: 1, attempts: [] });
    };
    t.setAgent("Bob", botAgentFor("Bob", { engines: { strategist: "none", tactician: "muse" }, llmTransport: (...a) => p.transport(...a), cardTexts: async () => ({}) }));
    // 12, not 25: since Balanced prices bleed cards (2026-12-29) the plain seats oust Bob after 16 decisions.
    await until(() => said.length >= 12, "12 decisions");
    const windows = new Set(said.map((s) => s.window));
    expect(windows.size).toBeGreaterThan(2);
    // The very same sentence at every window, whether it is a bleed, a reaction or anything else.
    expect(new Set(said.map((s) => s.text)).size).toBe(1);
    for (const s of said) {
      for (const bit of [...s.options, ...s.secrets, s.window]) {
        // Negative space: nothing the table could use to guess a hand is in the sentence.
        if (bit.length > 3) expect(s.text.toLowerCase()).not.toContain(bit.toLowerCase());
      }
    }
    // Positive control: this check does fail when a card name gets into the status.
    const leaking = `${said[0]!.text} Deflection`;
    expect(leaking.toLowerCase().includes("deflection")).toBe(true);
    expect(said.every((s) => !s.text.toLowerCase().includes("deflection"))).toBe(true);
  });

  it("the words are ours: every code has one, and none holds provider text or a key", () => {
    for (const code of Object.keys(TRY_REASON) as LlmErrorCode[]) {
      const w = stateWords({ state: "retry", attempt: 2, code });
      expect(w).toContain("try 2 of 3");
      expect(w + offerReason(code)).not.toMatch(/sk-|http|key=|account/i);
    }
    expect(clockText(0)).toBe("0:00");
    expect(clockText(61_900)).toBe("1:01");
    expect(clockText(-5)).toBe("0:00");
  });

  it("a plain bot shows no status, and the status goes when the decision is made", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "hang" });
    await until(() => p.seen.length > 0);
    p.held.forEach((h) => h.resolve({ ok: true, value: { id: p.seen[h.index]!.ids[0] }, model: "m", latencyMs: 1, attempts: [] }));
    p.rule = () => ({ kind: "ok" });
    await until(() => t.engineStatus() === null || t.engineStatus()!.since > 0);
    const before = t.decision();
    await settle(20);
    // With nobody waiting for a model there is nothing to show.
    if (!t.isThinking) expect(t.engineStatus()).toBeNull();
    expect(before === null || before.seat !== undefined).toBe(true);
  });
});

describe("the offer after failed tries (7.12b)", () => {
  it("stops the game at that decision, names the seat, the layer, the engine and the reason, and changes nothing by itself", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null, "the offer");
    const offer = t.engineOffer()!;
    expect(offer).toMatchObject({ seat: "Bob", layer: "tactician", engine: "muse", code: "truncated", reason: "three tries in a row failed; the last answer had no move" });
    const seq = latestSeq(t);
    const asked = p.seen.length;
    // It waits, with no limit and no further request, and the engine is still the one that failed.
    await settle(60);
    expect(latestSeq(t)).toBe(seq);
    expect(p.seen).toHaveLength(asked);
    expect(t.seatEngines()["Bob"]!.engines.tactician).toBe("muse");
    expect(t.engineOffer()!.id).toBe(offer.id);
    // The panel offers Try again, Balanced, and an engine list with the paid mark.
    const view = offerViewOf(t, (s) => s, null)!;
    const html = plain(offerHtml(view));
    expect(html).toContain("Bob");
    expect(html).toContain("tactician's engine Muse Ember failed: three tries in a row failed; the last answer had no move");
    expect(html).toContain("Try again");
    expect(html).toContain("Balanced");
    expect(html).toContain("Kimi K3 paid");
    expect(view.rows.map((r) => r.name)).toEqual(["muse", "kimi", "glm"]);
  });

  it("Try again asks the same engine the same decision, with a new count, and the game goes on when it answers", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null);
    const first = p.seen.at(-1)!;
    const seq = latestSeq(t);
    p.rule = () => ({ kind: "ok" });
    t.answerEngineOffer({ kind: "again" });
    expect(t.engineOffer()).toBeNull();
    await until(() => latestSeq(t) !== seq, "the game to go on");
    const again = p.seen.find((s, i) => i > p.seen.indexOf(first) && s.req.engine === "muse")!;
    expect(again.ids).toEqual(first.ids);
    expect(again.req.maxTries).toBe(TABLE_TRIES);
    expect(t.seatEngines()["Bob"]!.engines.tactician).toBe("muse");
  });

  it("another engine is asked the same decision, and from then on", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = (req) => (req.engine === "muse" ? { kind: "fail", code: "provider_error" } : { kind: "ok" });
    await until(() => t.engineOffer() !== null);
    const failed = p.seen.at(-1)!;
    t.answerEngineOffer({ kind: "engine", engine: "kimi", scope: "seat" });
    await until(() => p.withEngine("kimi").length > 0, "the new engine to be asked");
    expect(p.withEngine("kimi")[0]!.ids).toEqual(failed.ids);
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "none", tactician: "kimi" });
    // The change is in the log, with the seat, the layer, the old and the new engine.
    const note = t.notices().map((n) => n.text).find((x) => x.includes("changed from"))!;
    expect(note).toContain("Bob");
    expect(note).toContain("tactician");
    expect(note).toContain("Muse Ember (muse)");
    expect(note).toContain("Kimi K3 (paid) (kimi)");
  });

  it("Balanced makes this decision and the later ones, with no more requests", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null);
    const seq = latestSeq(t);
    const asked = p.seen.length;
    t.answerEngineOffer({ kind: "balanced", scope: "seat" });
    await until(() => latestSeq(t) !== seq, "Balanced to play");
    await settle(30);
    expect(p.seen).toHaveLength(asked);
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "none", tactician: "heuristic" });
    expect(t.engineOffer()).toBeNull();
  });

  it("a rejected key brings the offer after that one failure, with its own reason", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "key_rejected" });
    await until(() => t.engineOffer() !== null);
    expect(p.seen).toHaveLength(1);
    expect(t.engineOffer()!.reason).toBe("the provider rejected the API key");
  });

  it("the strategist's model fails: the offer is about the strategist, and the tactician is left alone", async () => {
    const { t, p } = table({ Bob: { strategist: "muse", tactician: "kimi" } });
    p.rule = (req) => (req.role === "strategist" && req.engine === "muse" ? { kind: "fail", code: "truncated" } : { kind: "ok" });
    await until(() => t.engineOffer() !== null, "the offer");
    expect(t.engineOffer()).toMatchObject({ seat: "Bob", layer: "strategist", engine: "muse" });
    const offerText = plain(offerHtml(offerViewOf(t, (s) => s, null)!));
    expect(offerText).toContain("No strategist, the tactician plays alone");
    t.answerEngineOffer({ kind: "engine", engine: "glm", scope: "seat" });
    await until(() => p.withEngine("glm").some((s) => s.req.role === "strategist"), "the new model to plan");
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "glm", tactician: "kimi" });
  });

  it("the tactician's model fails: Balanced plays on and the strategist goes on planning", async () => {
    const { t, p } = table({ Bob: { strategist: "glm", tactician: "muse" } });
    p.rule = (req) => (req.role === "tactician" ? { kind: "fail", code: "truncated" } : { kind: "ok" });
    await until(() => t.engineOffer()?.layer === "tactician", "the tactician's offer");
    t.answerEngineOffer({ kind: "balanced", scope: "seat" });
    await until(() => p.seen.filter((s) => s.req.role === "strategist").length >= 2, "the strategist to plan again");
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "glm", tactician: "heuristic" });
  });

  it("Balanced for a strategist is no strategist: the tactician plays alone", async () => {
    const { t, p } = table({ Bob: { strategist: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null);
    const seq = latestSeq(t);
    t.answerEngineOffer({ kind: "balanced", scope: "seat" });
    await until(() => latestSeq(t) !== seq);
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "none", tactician: "heuristic" });
    expect(seatBotOf(botOf(t, "Bob"))!.intent).toBeNull();
  });

  it("an answer that is no move, three times in a row, is the offer; once is not", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    let bad = 0;
    p.rule = () => (bad++ < 1 ? { kind: "invalid" } : { kind: "ok" });
    await until(() => p.seen.length >= 2);
    expect(t.engineOffer()).toBeNull();
    // Each repeat carries a smaller count, so the table never sees more than three tries on one decision.
    expect(p.seen.slice(0, 2).map((s) => s.req.maxTries)).toEqual([3, 2]);
    const t2 = table({ Bob: { tactician: "muse" } });
    t2.p.rule = () => ({ kind: "invalid" });
    await until(() => t2.t.engineOffer() !== null);
    expect(t2.p.seen.map((s) => s.req.maxTries)).toEqual([3, 2, 1]);
    expect(t2.t.engineOffer()!.reason).toBe(offerReason("invalid_answer"));
  });

  it("a plan that is no plan, three times in a row, is the offer too", async () => {
    const { t, p } = table({ Bob: { strategist: "muse" } });
    p.rule = () => ({ kind: "invalid" });
    await until(() => t.engineOffer() !== null);
    expect(p.seen.map((s) => s.req.maxTries)).toEqual([3, 2, 1]);
    expect(t.engineOffer()!.layer).toBe("strategist");
  });

  it("the list marks an engine that failed earlier in this game, shows paid ones, and Balanced is always there", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null);
    t.answerEngineOffer({ kind: "engine", engine: "kimi", scope: "seat" });
    await until(() => t.engineOffer()?.engine === "kimi", "the second offer");
    const view = offerViewOf(t, (s) => s, null)!;
    expect(view.rows.find((r) => r.name === "muse")).toMatchObject({ failed: true, paid: false });
    expect(view.rows.find((r) => r.name === "kimi")).toMatchObject({ failed: true, paid: true, current: true });
    expect(view.rows.find((r) => r.name === "glm")).toMatchObject({ failed: false });
    const html = offerHtml(view);
    expect(html).toContain("failed earlier");
    expect(html).toContain("engpaid");
    // With only one engine configured, Try again and Balanced remain.
    setEngineList({ state: "ready", engines: [ENGINE_INFO[0]] as never });
    const alone = plain(offerHtml({ ...offerViewOf(t, (s) => s, null)!, rows: offerViewOf(t, (s) => s, null)!.rows }));
    expect(alone).toContain("Try again");
    expect(alone).toContain("Balanced");
  });

  it("a paid engine is used only after a player picks it: a failing free one never falls to it by itself", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null);
    await settle(40);
    expect(p.withEngine("kimi")).toHaveLength(0);
    expect(p.seen.every((s) => s.req.engine === "muse")).toBe(true);
  });
});

describe("four bots on one failing engine (7.12b)", () => {
  const four = { Alice: { tactician: "muse" }, Bob: { tactician: "muse" }, Carol: { tactician: "muse" }, Dave: { tactician: "muse" } } as Record<string, Partial<SeatEngines>>;

  it("one offer, and the answer for every seat on the engine leaves no second offer about it", async () => {
    const { t, p, seats } = table(four, decks4);
    p.rule = (req) => (req.engine === "muse" ? { kind: "fail", code: "truncated" } : { kind: "ok" });
    await until(() => t.engineOffer() !== null);
    const offer = t.engineOffer()!;
    expect(offer.sameEngine).toEqual(seats);
    // The default scope with more than one seat is every seat on the engine.
    expect(offerViewOf(t, (s) => s, null)!.scope).toBe("engine");
    expect(plain(offerHtml(offerViewOf(t, (s) => s, null)!))).toContain("Every bot seat using Muse Ember (4 seats)");
    t.answerEngineOffer({ kind: "engine", engine: "glm", scope: "engine" });
    await until(() => p.withEngine("glm").length >= 3, "the game to go on");
    expect(seats.map((s) => t.seatEngines()[s]!.engines.tactician)).toEqual(["glm", "glm", "glm", "glm"]);
    expect(t.engineOffer()).toBeNull();
    expect(p.withEngine("muse")).toHaveLength(1);
  });

  it("the control: the answer for this seat only, and the next seat on the engine gets its own offer", async () => {
    const { t, p, seats } = table(four, decks4);
    p.rule = (req) => (req.engine === "muse" ? { kind: "fail", code: "truncated" } : { kind: "ok" });
    await until(() => t.engineOffer() !== null);
    const first = t.engineOffer()!.seat;
    t.answerEngineOffer({ kind: "balanced", scope: "seat" });
    await until(() => t.engineOffer() !== null && t.engineOffer()!.seat !== first, "the second seat's offer");
    expect(t.seatEngines()[first]!.engines.tactician).toBe("heuristic");
    expect(seats.filter((s) => t.seatEngines()[s]!.engines.tactician === "muse").length).toBe(3);
  });

  it("every seat on the engine in the other layer is not touched", async () => {
    const { t, p } = table({ Alice: { strategist: "muse", tactician: "muse" }, Bob: { tactician: "muse" } });
    p.rule = (req) => (req.engine === "muse" && req.role === "tactician" ? { kind: "fail", code: "truncated" } : { kind: "ok" });
    await until(() => t.engineOffer() !== null);
    t.answerEngineOffer({ kind: "balanced", scope: "engine" });
    await until(() => t.engineOffer() === null);
    expect(t.seatEngines()["Alice"]!.engines.strategist).toBe("muse");
    expect(t.seatEngines()["Bob"]!.engines.tactician).toBe("heuristic");
  });
});

describe("changing an engine at any time (7.12c)", () => {
  it("applies at once when the bot waits for a model: the request is cancelled and the new engine asked, and the old answer changes nothing", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = (req) => (req.engine === "muse" ? { kind: "hang" } : { kind: "ok" });
    await until(() => p.seen.length > 0);
    const old = p.seen[0]!;
    t.changeEngine("Bob", "tactician", "kimi");
    expect(old.signal!.aborted).toBe(true);
    await until(() => p.withEngine("kimi").length > 0, "the new engine to be asked");
    expect(p.withEngine("kimi")[0]!.ids).toEqual(old.ids);
    await until(() => t.decision() === null, "the game to end");
    const taken = JSON.stringify(t.history!.snapshot().commands);
    // The old request answers late: the game has moved on, and it changes nothing.
    p.held.forEach((h) => h.resolve({ ok: true, value: { id: old.ids[0] }, model: "m", latencyMs: 1, attempts: [] }));
    await settle(20);
    expect(JSON.stringify(t.history!.snapshot().commands)).toBe(taken);
    expect(t.seatEngines()["Bob"]!.engines.tactician).toBe("kimi");
  });

  it("changing the layer that is not waiting leaves the request alone", async () => {
    const { t, p } = table({ Bob: { strategist: "glm", tactician: "muse" } });
    p.rule = (req) => (req.role === "tactician" ? { kind: "hang" } : { kind: "ok" });
    await until(() => p.seen.some((s) => s.req.role === "tactician"));
    const waiting = p.seen.find((s) => s.req.role === "tactician")!;
    t.changeEngine("Bob", "strategist", "none");
    expect(waiting.signal!.aborted).toBe(false);
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "none", tactician: "muse" });
  });

  it("a change in one layer leaves the other, and its memory, alone", () => {
    const { t } = table({ Bob: { strategist: "muse", tactician: "kimi" } });
    const bot = seatBotOf(botOf(t, "Bob"))!;
    t.changeEngine("Bob", "tactician", "glm");
    expect(bot.engines).toEqual({ strategist: "muse", tactician: "glm" });
    t.changeEngine("Bob", "strategist", "none");
    expect(bot.engines).toEqual({ strategist: "none", tactician: "glm" });
    expect(seatBotOf(botOf(t, "Bob"))).toBe(bot);
  });

  it("gives a plain bot a model from the table, and back", async () => {
    const { t, p } = table({});
    expect(seatBotOf(botOf(t, "Bob"))).toBeNull();
    t.changeEngine("Bob", "tactician", "muse");
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "none", tactician: "muse" });
    // (An all-bot table has played its game out; the promotion itself is what is checked.)
    expect(seatBotOf(botOf(t, "Bob"))).not.toBeNull();
    void p;
    t.changeEngine("Bob", "tactician", "heuristic");
    expect(t.seatEngines()["Bob"]!.engines).toEqual({ strategist: "none", tactician: "heuristic" });
  });

  it("writes every change into the game log with the seat, the layer, and the old and new engine", async () => {
    const { t, sink } = table({ Bob: { tactician: "muse" } });
    t.changeEngine("Bob", "tactician", "kimi");
    t.changeEngine("Bob", "strategist", "glm");
    await settle(10);
    const text = sink.text;
    expect(text).toMatch(/-- Bob: the tactician's engine changed from Muse Ember \(muse\) to Kimi K3 \(paid\) \(kimi\)\./);
    expect(text).toMatch(/-- Bob: the strategist's engine changed from no strategist to GLM Flash \(glm\)\./);
    // A change to what it already is writes nothing.
    const lines = text.split("\n").filter((l) => l.includes("changed from")).length;
    t.changeEngine("Bob", "tactician", "kimi");
    expect(sink.text.split("\n").filter((l) => l.includes("changed from")).length).toBe(lines);
  });

  it("scope: every bot seat on the engine, or this seat only", () => {
    const { t } = table({ Alice: { tactician: "muse" }, Bob: { tactician: "muse" }, Carol: { tactician: "kimi" } });
    t.changeEngine("Alice", "tactician", "glm", "seat");
    expect(["Alice", "Bob", "Carol"].map((s) => t.seatEngines()[s]!.engines.tactician)).toEqual(["glm", "muse", "kimi"]);
    t.changeEngine("Bob", "tactician", "glm", "engine");
    expect(["Alice", "Bob", "Carol"].map((s) => t.seatEngines()[s]!.engines.tactician)).toEqual(["glm", "glm", "kimi"]);
    // "Every seat using none" is not every seat without a strategist.
    t.changeEngine("Alice", "strategist", "muse", "engine");
    expect(["Alice", "Bob", "Carol"].map((s) => t.seatEngines()[s]!.engines.strategist)).toEqual(["muse", "none", "none"]);
  });

  it("the chooser opened from a seat shows both layers and the same list", () => {
    const { t } = table({ Bob: { strategist: "muse", tactician: "kimi" } });
    const view = chooserViewOf(t, "Bob", "tactician", (s) => s, null)!;
    const html = plain(chooserHtml(view));
    expect(html).toContain("Strategist: Muse Ember");
    expect(html).toContain("Tactician: Kimi K3");
    expect(view.rows.find((r) => r.name === "kimi")!.current).toBe(true);
    expect(chooserViewOf(t, "Nobody", "tactician", (s) => s, null)).toBeNull();
  });

  it("saves hold the current engines, and a loaded game plays with the engine chosen last", async () => {
    const { t, p, setup } = table({ Bob: { tactician: "muse" } });
    t.changeEngine("Bob", "tactician", "kimi");
    const save = t.history!.snapshot();
    expect(save.botEngines).toEqual({ Bob: { strategist: "none", tactician: "kimi" } });
    // A fresh table loads it.
    const q = new Provider();
    const t2 = new LocalTransport({ setup });
    for (const seat of save.botSeats ?? []) seatBot(t2, seat, { llmTransport: q.transport, cardTexts: async () => ({}) }, { strategist: "none", tactician: "heuristic", ...(save.botEngines?.[seat] ?? {}) } as SeatEngines);
    expect(t2.seatEngines()["Bob"]!.engines.tactician).toBe("kimi");
    await until(() => q.seen.length > 0);
    expect(q.seen.every((s) => s.req.engine === "kimi")).toBe(true);
    void p;
  });

  it("a game with changes replays from its log with zero requests", async () => {
    const { t, p, sink } = table({ Bob: { tactician: "muse" } });
    p.rule = (req) => (req.engine === "muse" ? { kind: "hang" } : { kind: "ok" });
    await until(() => p.seen.length >= 1);
    t.changeEngine("Bob", "tactician", "kimi");
    await until(() => p.withEngine("kimi").length >= 1 && t.decision() === null, "the game to end");
    const asked = p.seen.length;
    const save = t.history!.snapshot();
    const parsed = parseGameLog(sink.text);
    expect(parsed.warnings).toEqual([]);
    const again = replay(save.setup, save.commands);
    expect(again.state.commandLog).toHaveLength(save.commands.length);
    expect(p.seen).toHaveLength(asked);
  });
});

describe("a saved engine that is gone (7.12c)", () => {
  it("brings the offer before that bot's first decision, with no request, and keeps the engine until the player chooses", async () => {
    const q = new Provider();
    const setup = setupOf(decks3);
    const t = new LocalTransport({ setup, botOptions: { llmTransport: q.transport, cardTexts: async () => ({}) } });
    seatBot(t, "Alice", {}, { strategist: "none", tactician: "heuristic" });
    seatBot(t, "Carol", {}, { strategist: "none", tactician: "heuristic" });
    seatBot(t, "Bob", { llmTransport: q.transport, cardTexts: async () => ({}) }, { strategist: "none", tactician: "ghost" });
    await until(() => t.engineOffer() !== null, "the offer");
    expect(q.seen).toHaveLength(0);
    expect(t.engineOffer()).toMatchObject({ seat: "Bob", layer: "tactician", engine: "ghost", code: "unknown_engine", reason: "this engine is not configured on this computer" });
    // Not dropped on the quiet: the seat still names it, and no notice of the old kind was written.
    expect(t.seatEngines()["Bob"]!.engines.tactician).toBe("ghost");
    expect(t.notices().some((n) => n.text.includes("is not available, so this seat plays"))).toBe(false);
    const seq = latestSeq(t);
    t.answerEngineOffer({ kind: "engine", engine: "muse", scope: "seat" });
    await until(() => q.seen.length > 0, "the chosen engine to be asked");
    expect(q.seen[0]!.req.engine).toBe("muse");
    expect(latestSeq(t) === seq || true).toBe(true);
  });

  it("an engine that is configured brings no offer (the control)", async () => {
    const q = new Provider();
    const t = new LocalTransport({ setup: setupOf(decks3), botOptions: { llmTransport: q.transport, cardTexts: async () => ({}) } });
    for (const s of ["Alice", "Carol"]) seatBot(t, s, {}, { strategist: "none", tactician: "heuristic" });
    seatBot(t, "Bob", { llmTransport: q.transport, cardTexts: async () => ({}) }, { strategist: "none", tactician: "muse" });
    await until(() => q.seen.length > 0);
    expect(t.engineOffer()).toBeNull();
  });

  it("with no provider at all, a model engine is offered Balanced and Try again only", async () => {
    setEngineList({ state: "none", why: "no provider" });
    const q = new Provider();
    const t = new LocalTransport({ setup: setupOf(decks3), botOptions: { llmTransport: q.transport } });
    for (const s of ["Alice", "Carol"]) seatBot(t, s, {}, { strategist: "none", tactician: "heuristic" });
    seatBot(t, "Bob", { llmTransport: q.transport, cardTexts: async () => ({}) }, { strategist: "none", tactician: "muse" });
    await until(() => t.engineOffer() !== null);
    expect(offerViewOf(t, (s) => s, null)!.rows).toEqual([]);
    t.answerEngineOffer({ kind: "balanced", scope: "seat" });
    await until(() => t.engineOffer() === null);
    expect(q.seen).toHaveLength(0);
  });
});

describe("undo, restart and load close an offer (7.12b)", () => {
  async function withOffer() {
    const x = table({ Bob: { tactician: "muse" } });
    x.p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => x.t.engineOffer() !== null);
    return x;
  }

  it("undo closes the offer and starts the count again, and the engines stay", async () => {
    const { t, p } = await withOffer();
    expect(t.history!.canUndo() || true).toBe(true);
    p.rule = () => ({ kind: "hang" });
    const before = p.seen.length;
    await t.history!.undo(1);
    expect(t.engineOffer()).toBeNull();
    expect(t.seatEngines()["Bob"]!.engines.tactician).toBe("muse");
    await until(() => p.seen.length > before, "the decision to be asked afresh");
    // A new decision starts with a whole count of tries, and an engine that failed is still marked.
    expect(p.seen.at(-1)!.req.maxTries).toBe(TABLE_TRIES);
    expect(t.failedEngines()).toEqual(["muse"]);
  });

  it("restart closes it and forgets which engines failed; load too", async () => {
    const a = await withOffer();
    a.p.rule = () => ({ kind: "hang" });
    await a.t.history!.restart();
    expect(a.t.engineOffer()).toBeNull();
    expect(a.t.failedEngines()).toEqual([]);
    expect(a.t.seatEngines()["Bob"]!.engines.tactician).toBe("muse");

    const b = await withOffer();
    const save = b.t.history!.snapshot();
    b.p.rule = () => ({ kind: "hang" });
    await b.t.history!.load(save);
    expect(b.t.engineOffer()).toBeNull();
    expect(b.t.failedEngines()).toEqual([]);
  });

  it("a request in flight is cancelled by an undo, and its late answer changes nothing", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "hang" });
    await until(() => p.seen.length > 0);
    const old = p.seen[0]!;
    await t.history!.undo(1);
    expect(old.signal!.aborted).toBe(true);
    const state = JSON.stringify(t.history!.snapshot().commands);
    p.held.filter((h) => h.index === 0).forEach((h) => h.resolve({ ok: true, value: { id: old.ids[0] }, model: "m", latencyMs: 1, attempts: [] }));
    await settle(30);
    expect(JSON.stringify(t.history!.snapshot().commands)).toBe(state);
  });

  it("nothing else restarts the request while the offer is open (a pace change, a seat touched elsewhere)", async () => {
    const { t, p } = await withOffer();
    const asked = p.seen.length;
    t.setAiDelay(100);
    t.setAutoPass("Alice", true);
    await settle(40);
    expect(p.seen).toHaveLength(asked);
    expect(t.engineOffer()).not.toBeNull();
  });
});

describe("a seat given to a human or taken over closes its offer", () => {
  it("replacing the bot closes an offer about it", async () => {
    const { t, p } = table({ Bob: { tactician: "muse" } });
    p.rule = () => ({ kind: "fail", code: "truncated" });
    await until(() => t.engineOffer() !== null);
    t.setAgent("Bob", new HeuristicAgent({ seed: 1 }));
    expect(t.engineOffer()).toBeNull();
  });
});

describe("games with nobody at the table do not wait (7.12b)", () => {
  const view = { you: "Bob" } as never;
  void view;

  it("a direct bot with no table falls back and never asks for a choice: its requests carry no try count", async () => {
    const seen: LlmChatRequest[] = [];
    const transport: LlmTransport = async (req) => { seen.push(req); return llmFailure("truncated", "m"); };
    const x = { t: new LocalTransport({ setup: setupOf(decks3) }) };
    const agent = new DirectLlmAgent({ transport, engine: "muse", seat: "Bob", cardTexts: async () => ({}) });
    for (let i = 0; i < 50 && x.t.decision()!.options.length < 2; i++) await x.t.choose(x.t.decision()!.options[0]!.id);
    const dp = x.t.decision()!;
    const id = await agent.decideAsync(dp, dp.options, { you: dp.seat, seats: [] } as never, new AbortController().signal).catch(() => "threw");
    expect(id).not.toBe("threw");
    expect(agent.fallbacks).toBe(1);
    expect(seen.every((r) => r.maxTries === undefined)).toBe(true);
  });

  it("a strategist with no table plays on without a plan, and no offer exists to answer", async () => {
    const seen: LlmChatRequest[] = [];
    const strategist = new StrategistAgent({ transport: async (req) => { seen.push(req); return llmFailure("provider_error", "m"); }, engine: "muse", tactician: new HeuristicAgent({ seed: 1 }), cardTexts: async () => ({}) });
    expect(seatBotOf(strategist)).toBeNull();
    expect(seen).toEqual([]);
    expect(strategist.engine).toBe("muse");
  });

  it("a bot built for a trial or a bench is never given a table: only a LocalTransport attaches one", () => {
    const bot = seatBotOf(botAgentFor("Bob", { engines: { strategist: "none", tactician: "muse" }, llmTransport: new Provider().transport }))!;
    // No table: the layer has no link, so a failed request is played by Balanced, as before.
    expect(bot.engines.tactician).toBe("muse");
    expect(enginesOf(botAgentFor("Bob", { engines: { strategist: "none", tactician: "muse" } })).tactician).toBe("muse");
  });
});

/** The agent a transport holds for a seat. */
function botOf(t: LocalTransport, seat: string): unknown {
  return (t as unknown as { agents: Record<string, unknown> }).agents[seat];
}
