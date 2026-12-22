/**
 * Verification wave 341 — priority T2 mixed gaps found by the lookup:
 * 4.206 Üresség (G6) — the "+1 vote" half had no assertion.
 * 3.1924 Tabriz Assembly — LSJ 20100203-2 (group G00092, "unique cards with a
 *   burn option"): unique has no bearing on the burn option, and you cannot
 *   burn it if you meet the requirement, even with a copy already in play.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf, vampireVotes } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

function asVampire(m: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

function votesGame(preyPool: number) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { title: "bishop", sect: "sabbat" });
  asVampire(v1, "Üresség (G6)");
  state.seats[1]!.pool = preyPool;
  state.seats[0]!.hand.push({ id: "au", name: "Anarchist Uprising" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "play:Anarchist Uprising"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine, v1 };
}
function referendum(state: GameState) {
  const f = state.frames.find((x) => x.kind === "referendum");
  if (f?.kind !== "referendum") throw new Error("no referendum");
  return f;
}

describe("Üresség (G6) — 4.206", () => {
  it("gets +1 vote while the prey has 10 or fewer pool", () => {
    const { state, v1 } = votesGame(10);
    const base = vampireVotes(state, referendum(state), v1).votes;
    expect(base).toBeGreaterThanOrEqual(2); // bishop 1 + Üresség 1
    const high = votesGame(11);
    const hv = vampireVotes(high.state, referendum(high.state), high.v1).votes;
    expect(base - hv).toBe(1);
  });
});

describe("Tabriz Assembly — printed +1 hand size", () => {
  it("playing it gives its controller +1 hand size (and nobody else)", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    state.seats[0]!.minions[0]!.clan = "True Brujah";
    state.seats[0]!.hand.push({ id: "tab", name: "Tabriz Assembly" });
    const before = handSizeOf(state, "Alice");
    const bob = handSizeOf(state, "Bob");
    const e = new VtesEngine(state, testRegistry);
    const play = e.decision()!.options.find((o) => o.id.startsWith("play:Tabriz Assembly"));
    if (!play) throw new Error("not offered");
    runTrace(e, [["Alice", play.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "tab")).toBe(true);
    expect(handSizeOf(state, "Alice")).toBe(before + 1);
    expect(handSizeOf(state, "Bob")).toBe(bob);
  });
});

describe("Tabriz Assembly — LSJ 20100203-2", () => {
  function master(copyInPlay: boolean, trueBrujah: boolean) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    state.seats[0]!.hand.push({ id: "tab2", name: "Tabriz Assembly" });
    if (copyInPlay) {
      state.seats[0]!.permanents.push({ card: { id: "tab", name: "Tabriz Assembly" }, locked: false,
        usedThisPhase: false, statics: { handSize: 1 }, tags: ["location"] });
    }
    if (trueBrujah) state.seats[0]!.minions[0]!.clan = "True Brujah";
    return state;
  }
  it("LSJ 20100203-2: with a copy in play and NO True Brujah the card can still be burned (unique has no bearing)", () => {
    const state = master(true, false);
    expect(testRegistry["Tabriz Assembly"]!.burnOptionDiscardable!(state, "Alice")).toBe(true);
  });
  it("LSJ 20100203-2: with a copy in play AND a ready True Brujah it cannot be burned (positive control above)", () => {
    const state = master(true, true);
    expect(testRegistry["Tabriz Assembly"]!.burnOptionDiscardable!(state, "Alice")).toBe(false);
  });
});


// ---------------------------------------------------------------------------
// Bum's Rush (100266) — group G00020 "Action not replaced"
// ---------------------------------------------------------------------------
describe("Bum's Rush (100266) — 3.266", () => {
  const P3 = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]] as [string, string][];
  function rush() {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "br", name: "Bum's Rush" }];
    state.seats[0]!.library.unshift({ id: "lib1", name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.map((o) => o.id).find((o) => o.startsWith("play:Bum's Rush") && o.includes(":W:"));
    if (!play) throw new Error("no play option");
    runTrace(engine, [["Alice", play], ...P3, ...P3]);
    return { state, engine };
  }
  function pump(state: GameState, engine: VtesEngine) {
    for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision();
      if (!d) break;
      const pick = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id.startsWith("strike:")) ?? d.options[0]!;
      runTrace(engine, [[d.seat, pick.id]]);
    }
  }
  it("printed: the acting minion gets 1 optional maneuver in that combat (and only 1)", () => {
    const { state, engine } = rush();
    let credits: number | null = null;
    for (let i = 0; i < 160 && credits === null && state.frames.some((f) => f.kind === "action"); i++) {
      const cf = state.frames.find((f) => f.kind === "combat");
      if (cf?.kind === "combat") credits = cf.maneuverCredits.acting;
      else {
        const d = engine.decision()!;
        runTrace(engine, [[d.seat, d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id]]);
      }
    }
    expect(credits).toBe(1);
  });
  it("LSJ 20101021: not replaced while the action is live; replaced once it has ended", () => {
    const { state, engine } = rush();
    expect(state.frames.some((f) => f.kind === "action")).toBe(true);
    expect(state.seats[0]!.hand.length).toBe(0);
    pump(state, engine);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(true);
  });
  it("LSJ 20001120: when blocked it is not replaced during the combat; replaced when the action ends", () => {
    const { state, engine } = rush();
    let blocked = false;
    for (let i = 0; i < 160 && state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision()!;
      const block = d.options.find((o) => o.id.startsWith("block:"));
      if (block && !blocked) {
        blocked = true;
        runTrace(engine, [[d.seat, block.id]]);
        continue;
      }
      if (blocked && state.frames.some((f) => f.kind === "combat")) {
        expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(false);
      }
      const pick = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id.startsWith("strike:")) ?? d.options[0]!;
      runTrace(engine, [[d.seat, pick.id]]);
    }
    expect(blocked).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(true);
  });
});
