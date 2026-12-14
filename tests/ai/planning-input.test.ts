/**
 * THE PLANNING INPUT SHOWS ONLY WHAT THE SEAT MAY SEE (openspec boty-2-liga,
 * task 7.7; src/ai/planning-input.ts).
 *
 * Whole dealt games are played with strategist seats; every request the
 * strategist builds is checked against the real state at the moment it is
 * built, with the open-decklists rule on and off:
 *
 *  - no hidden card instance appears under its real name (the structural walk
 *    of information-boundary.test.ts, over the parsed prompt);
 *  - with the rule off, no name that only another seat's hidden hand holds
 *    appears at all, and no other seat's list is there;
 *  - the own deck is a SORTED composition, never the raw `deckList.crypt`,
 *    which is in dealt order (its first four names are the face-down
 *    uncontrolled region);
 *  - the same walk is run over the direct bot's prompt, which never held a
 *    deck list.
 *
 * Positive controls prove each detector can fail: a leaked opponent hand
 * card, and the own crypt in dealt order.
 */

import { describe, expect, it } from "vitest";
import "../../src/ui/history.ts";
import { FACE_DOWN, redactFor, viewFor } from "../../src/engine/agent.ts";
import { openHandsFor } from "../../src/engine/derived.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { IntentTactician } from "../../src/ai/intent-tactician.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { StrategistAgent } from "../../src/ai/strategist-agent.ts";
import { DirectLlmAgent } from "../../src/ai/direct-llm-agent.ts";
import type { LlmChatRequest, LlmChatResult, LlmTransport } from "../../src/ai/llm-types.ts";
import { preconDeck, supportedPrecons } from "../../src/ui/deckimport.ts";
import { buildGame } from "../../src/ui/decks.ts";

const registry = buildHandlerRegistry();
const SEATS: SeatId[] = ["A", "B", "C", "D"];
const precons = supportedPrecons().filter((p) => p.playable);
const decksFor = () => SEATS.map((s, i) => preconDeck(precons[i % precons.length]!.set, precons[i % precons.length]!.name, s)!);

const ok = (value: unknown): LlmChatResult => ({ ok: true, value, model: "stub", latencyMs: 1, attempts: [{ model: "stub", ok: true, retries: 0, latencyMs: 1 }] });

/** Every `{id, name}` anywhere in a value (as information-boundary.test.ts walks a view). */
function namedCards(v: unknown, out: Map<string, Set<string>>): void {
  if (Array.isArray(v)) { for (const x of v) namedCards(x, out); return; }
  if (v === null || typeof v !== "object") return;
  const o = v as Record<string, unknown>;
  if (typeof o["id"] === "string" && typeof o["name"] === "string") {
    const seen = out.get(o["id"]) ?? new Set<string>();
    seen.add(o["name"]);
    out.set(o["id"], seen);
  }
  for (const k of Object.keys(o)) namedCards(o[k], out);
}

/** The instances `seat` may not read, from the real state (the rules of information-boundary.test.ts). */
function hiddenFrom(state: GameState, seat: SeatId): Set<string> {
  const open = openHandsFor(state, seat);
  const known = new Set(state.knowledge?.[seat] ?? []);
  const out = new Set<string>();
  for (const s of state.seats) {
    if (s.id !== seat && !open.includes(s.id)) for (const c of s.hand) if (!known.has(c.id)) out.add(c.id);
    for (const c of s.library) out.add(c.id);
    for (const m of s.crypt) out.add(m.id);
    if (s.id === seat) continue;
    for (const u of s.uncontrolled) out.add(u.card.id);
  }
  return out;
}

/** Names that only another seat's HIDDEN hand holds: not in any public place, nor in a list the seat may read. */
function secretNames(state: GameState, seat: SeatId, ruleOn: boolean): string[] {
  const hidden = hiddenFrom(state, seat);
  const secret = new Set<string>();
  for (const s of state.seats) if (s.id !== seat) for (const c of s.hand) if (hidden.has(c.id)) secret.add(c.name);
  const legit = new Set<string>();
  const add = (name: string): void => { legit.add(name); };
  for (const s of state.seats) {
    for (const c of s.ashHeap ?? []) add(c.name);
    for (const p of s.permanents) add(p.card.name);
    for (const m of s.minions) { add(m.name); for (const p of m.attached) add(p.card.name); }
    if (s.id === seat) {
      for (const c of s.hand) add(c.name);
      for (const u of s.uncontrolled) add(u.card.name);
    }
    if ((s.id === seat || ruleOn) && s.deckList) for (const n of [...s.deckList.crypt, ...s.deckList.library]) add(n);
  }
  // A card played this game is public; so is anything the log names.
  for (const ev of state.eventLog) {
    const name = (ev as { name?: string; cardName?: string }).name ?? (ev as { cardName?: string }).cardName;
    if (typeof name === "string") add(name);
  }
  return [...secret].filter((n) => !legit.has(n));
}

/** Does `v` hold an array whose names, in order, contain `order` as a run? */
function holdsOrder(v: unknown, order: string[]): boolean {
  if (Array.isArray(v)) {
    const names = v.map((x) => (typeof x === "string" ? x : (x as { name?: unknown } | null)?.name)).filter((x): x is string => typeof x === "string");
    if (names.length >= order.length) {
      for (let i = 0; i + order.length <= names.length; i++) if (order.every((n, j) => names[i + j] === n)) return true;
    }
    return v.some((x) => holdsOrder(x, order));
  }
  if (v !== null && typeof v === "object") return Object.values(v as object).some((x) => holdsOrder(x, order));
  return false;
}

interface Checked { requests: number; failures: string[]; sawLists: number }

/** Every problem with one request built by `seat` at `state`. */
function problemsWith(req: LlmChatRequest, state: GameState, seat: SeatId, ruleOn: boolean): string[] {
  const bad: string[] = [];
  const parsed = JSON.parse(req.prompt) as Record<string, unknown>;
  // 1. no hidden instance under its real name
  const seen = new Map<string, Set<string>>();
  namedCards(parsed, seen);
  for (const id of hiddenFrom(state, seat)) for (const name of seen.get(id) ?? []) if (name !== FACE_DOWN) bad.push(`hidden ${id} is shown as ${name}`);
  // 2. rule off: nothing only a hidden hand holds, and no other seat's list
  const text = req.system + " " + req.prompt;
  for (const name of secretNames(state, seat, ruleOn)) if (text.includes(JSON.stringify(name))) bad.push(`hidden hand card ${name} is in the request`);
  if (!ruleOn && parsed["otherDecks"] !== undefined) bad.push("another seat's deck list is there with the rule off");
  if (ruleOn && parsed["otherDecks"] === undefined) bad.push("the rule is on and no other list is given");
  // 3. the own crypt never in dealt order
  const own = state.seats.find((s) => s.id === seat)!;
  const dealt = own.deckList!.crypt;
  const sorted = [...dealt].sort((a, b) => a.localeCompare(b));
  if (dealt.some((n, i) => n !== sorted[i]) && holdsOrder(parsed, dealt)) bad.push("the own crypt is in dealt order");
  return bad;
}

async function play(seed: number, ruleOn: boolean, strategists: SeatId[], maxDecisions = 5000): Promise<Checked & { prompts: string[] }> {
  const engine = new VtesEngine(buildGame({ decks: decksFor(), seed, maxTurns: 12, ...(ruleOn ? { openDecklists: true } : {}) }), registry);
  const checked: Checked & { prompts: string[] } = { requests: 0, failures: [], sawLists: 0, prompts: [] };
  const agents: Record<SeatId, { decideAsync?: SafeAgent["decideAsync"]; decide: SafeAgent["decide"] }> = {};
  for (const seat of SEATS) {
    if (!strategists.includes(seat)) { agents[seat] = new HeuristicAgent({ seed: seed + seat.charCodeAt(0) }); continue; }
    const transport: LlmTransport = async (req) => {
      checked.requests++;
      checked.prompts.push(req.prompt);
      for (const p of problemsWith(req, engine.state, seat, ruleOn)) checked.failures.push(`${seat}: ${p}`);
      if (JSON.parse(req.prompt)["otherDecks"] !== undefined) checked.sawLists++;
      return ok({ posture: "build", reason: "a plan" });
    };
    agents[seat] = new SafeAgent(new StrategistAgent({ transport, engine: "muse", tactician: new IntentTactician({ seed }), cardTexts: async () => ({}) }));
  }
  for (let n = 0; n < maxDecisions; n++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const agent = agents[dp.seat]!;
    const ask = agent.decideAsync;
    const id = ask
      ? await agent.decideAsync!(dp, dp.options, view, new AbortController().signal, redactFor(engine.state, dp.seat))
      : agent.decide(dp, dp.options, view);
    engine.choose(id);
  }
  return checked;
}

describe("the planning input holds nothing the seat may not see (over whole games)", () => {
  for (const ruleOn of [false, true]) {
    it(`checks every planning request, with the open-decklists rule ${ruleOn ? "on" : "off"}`, async () => {
      const a = await play(11, ruleOn, ["A", "C"]);
      const b = await play(23, ruleOn, ["B"]);
      expect(a.failures).toEqual([]);
      expect(b.failures).toEqual([]);
      // Not vacuous: there were many requests, from different seats.
      expect(a.requests).toBeGreaterThan(5);
      expect(b.requests).toBeGreaterThan(2);
      // The rule really changes the input.
      expect(a.sawLists > 0).toBe(ruleOn);
    });
  }
});

describe("the detectors can fail (positive controls)", () => {
  // One real request, built at the start of a game, to corrupt.
  async function oneRequest(ruleOn: boolean): Promise<{ req: LlmChatRequest; state: GameState; seat: SeatId }> {
    const engine = new VtesEngine(buildGame({ decks: decksFor(), seed: 11, maxTurns: 12, ...(ruleOn ? { openDecklists: true } : {}) }), registry);
    const heur = new HeuristicAgent({ seed: 1 });
    let seen: LlmChatRequest | null = null;
    const agent = new StrategistAgent({ transport: async (req) => { seen ??= req; return ok({ posture: "build", reason: "x" }); }, engine: "muse", tactician: new IntentTactician({ seed: 1 }), cardTexts: async () => ({}) });
    for (let n = 0; n < 3000 && !seen; n++) {
      const dp = engine.decision()!;
      const view = viewFor(engine.state, dp.seat);
      if (dp.seat === "A") await agent.decideAsync(dp, dp.options, view, new AbortController().signal, redactFor(engine.state, "A"));
      engine.choose(heur.decide(dp, dp.options, view));
    }
    return { req: seen!, state: engine.state, seat: "A" };
  }

  it("flags a leaked opponent hand card, by name with the rule off", async () => {
    const { req, state, seat } = await oneRequest(false);
    expect(problemsWith(req, state, seat, false)).toEqual([]);
    const secret = secretNames(state, seat, false);
    // The fixture has something to leak: a card only a hidden hand holds.
    expect(secret.length).toBeGreaterThan(0);
    const parsed = JSON.parse(req.prompt) as Record<string, unknown>;
    const leaky: LlmChatRequest = { ...req, prompt: JSON.stringify({ ...parsed, scouting: { theirHand: secret } }) };
    expect(problemsWith(leaky, state, seat, false).join("\n")).toContain("is in the request");
  });

  it("flags a leaked opponent hand card, by instance with the rule on", async () => {
    const { req, state, seat } = await oneRequest(true);
    expect(problemsWith(req, state, seat, true)).toEqual([]);
    const theirs = state.seats.find((s) => s.id !== seat)!.hand.slice(0, 3);
    const parsed = JSON.parse(req.prompt) as Record<string, unknown>;
    const leaky: LlmChatRequest = { ...req, prompt: JSON.stringify({ ...parsed, lookahead: { hand: theirs } }) };
    expect(problemsWith(leaky, state, seat, true).join("\n")).toContain("hidden");
  });

  it("flags the own crypt written in dealt order (and the real input is a sorted composition)", async () => {
    const { req, state, seat } = await oneRequest(false);
    const dealt = state.seats.find((s) => s.id === seat)!.deckList!.crypt;
    // Precondition: the dealt order is NOT the sorted order, or this control could not tell them apart.
    expect([...dealt].sort((a, b) => a.localeCompare(b))).not.toEqual(dealt);
    expect(problemsWith(req, state, seat, false)).toEqual([]);
    const parsed = JSON.parse(req.prompt) as Record<string, unknown>;
    const leaky: LlmChatRequest = { ...req, prompt: JSON.stringify({ ...parsed, yourDeck: { crypt: dealt, library: [] } }) };
    expect(problemsWith(leaky, state, seat, false)).toContain("the own crypt is in dealt order");
    // The real composition lists each name once with its count, sorted by name.
    const real = (parsed["yourDeck"] as { crypt: Array<{ name: string; count: number }> }).crypt;
    expect(real.map((c) => c.name)).toEqual([...real.map((c) => c.name)].sort((a, b) => (a < b ? -1 : 1)));
    expect(real.reduce((n, c) => n + c.count, 0)).toBe(dealt.length);
  });
});

describe("the direct bot's prompt has no deck list and so no crypt order", () => {
  it("holds no deckList and never the dealt crypt order, over a whole game of direct bots", async () => {
    const engine = new VtesEngine(buildGame({ decks: decksFor(), seed: 17, maxTurns: 8 }), registry);
    const prompts: string[] = [];
    const bots: Record<SeatId, DirectLlmAgent> = {};
    for (const seat of SEATS) {
      bots[seat] = new DirectLlmAgent({
        seat, cardTexts: async () => ({}),
        transport: async (req) => {
          prompts.push(req.prompt);
          const ids = (req.schema.schema as { properties: { id: { enum: string[] } } }).properties.id.enum;
          return ok({ id: ids[0] });
        },
      });
    }
    const dealt = engine.state.seats.find((s) => s.id === "A")!.deckList!.crypt;
    for (let n = 0; n < 3000; n++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      engine.choose(await bots[dp.seat]!.decideAsync(dp, dp.options, view, new AbortController().signal, redactFor(engine.state, dp.seat)));
    }
    expect(prompts.length).toBeGreaterThan(10);
    for (const p of prompts) {
      expect(p).not.toContain("deckList");
      expect(holdsOrder(JSON.parse(p), dealt)).toBe(false);
    }
    // The control: the detector does see the order when it is there.
    expect(holdsOrder({ x: dealt }, dealt)).toBe(true);
  });
});

describe("the planning prompt's size", () => {
  it("is measured for five precons, with the rule on (the largest input there is)", async () => {
    const five = precons.slice(0, 5);
    const sizes: number[] = [];
    for (let i = 0; i < five.length; i++) {
      const decks = SEATS.map((s, j) => preconDeck(five[(i + j) % five.length]!.set, five[(i + j) % five.length]!.name, s)!);
      const engine = new VtesEngine(buildGame({ decks, seed: 3 + i, maxTurns: 8, openDecklists: true }), registry);
      const heur = new HeuristicAgent({ seed: 1 });
      let size = 0;
      // The card texts are what weigh: give every card a text of a typical length.
      const texts = async (names: string[]): Promise<Record<string, string>> => Object.fromEntries(names.map((n) => [n, "x".repeat(260)]));
      const agent = new StrategistAgent({ transport: async (req) => { size = size || req.prompt.length; return ok({ posture: "build", reason: "x" }); }, engine: "muse", tactician: new IntentTactician({ seed: 1 }), cardTexts: texts });
      for (let n = 0; n < 3000 && !size; n++) {
        const dp = engine.decision()!;
        const view = viewFor(engine.state, dp.seat);
        if (dp.seat === "A") await agent.decideAsync(dp, dp.options, view, new AbortController().signal, redactFor(engine.state, "A"));
        engine.choose(heur.decide(dp, dp.options, view));
      }
      sizes.push(size);
    }
    // Four full lists with a 260-character text per card name: a few tens of thousands of characters, far inside the bridge's 600,000.
    for (const s of sizes) { expect(s).toBeGreaterThan(5_000); expect(s).toBeLessThan(150_000); }
    // eslint-disable-next-line no-console
    console.log(`planning prompt sizes (chars, rule on, 260-char texts): ${sizes.join(", ")}`);
  });
});
