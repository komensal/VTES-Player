/**
 * A cancelled referendum hands back only a political action card PLAYED FROM THE HAND, once
 * (openspec siec-wartosci-v2, V5).
 *
 * Telepathic Vote Counting [aus] / Delaying Tactics: "Cancel the referendum. If a political action card was
 * played to call this referendum, return it to its owner's hand (discard down afterward)." Rulings: it "will
 * only retrieve a political action card played from the hand (eg. it does not retrieve an in-play Rumors of
 * Gehenna)" [LSJ 20041130] [LSJ 20100527]; on a Charming Lobby referendum "the chosen political action card
 * (if any) goes back into its owner's hand" [ANK 20201029-2].
 *
 * Self-play found three ways one card ended up in two zones: the political action card was put in the hand
 * while its copy stayed in the ash heap; a card IN PLAY that granted the referendum (Anarch Revolt, Black
 * Forest Base) was put in the hand while it stayed in play; and a Charming Lobby call returned its card twice.
 */

import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

/** Answers the script's head when it is offered to that seat, otherwise pass / end / the first option. */
function drive(engine: VtesEngine, state: GameState, script: Array<[string, string]>): string[][] {
  const queue = [...script];
  const seen: string[][] = [];
  let moved = false;
  for (let i = 0; i < 300; i++) {
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    seen.push(ids);
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? ids.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else pick = ids.find((id) => id === "pass") ?? ids.find((id) => id === "end") ?? ids[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

/** Every zone of every seat that holds the card, by name of the zone. */
function zonesOf(state: GameState, id: string): string[] {
  const out: string[] = [];
  for (const s of state.seats) {
    for (const c of s.hand) if (c.id === id) out.push(`${s.id}.hand`);
    for (const c of s.ashHeap ?? []) if (c.id === id) out.push(`${s.id}.ashHeap`);
    for (const p of s.permanents) if (p.card.id === id) out.push(`${s.id}.inPlay`);
    for (const m of s.minions) for (const p of m.attached) if (p.card.id === id) out.push(`${s.id}.on:${m.id}`);
  }
  return out;
}

function game(): GameState {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { disciplines: { aus: "basic", pre: "basic" }, blood: 4 });
  state.seats[0]!.hand = [{ id: "tvc", name: "Telepathic Vote Counting" }];
  return state;
}

const cancelled = (state: GameState): boolean => state.eventLog.some((e) => e.type === "ReferendumCancelled");

describe("Telepathic Vote Counting cancels: what comes back", () => {
  it("a political action card played from the hand: back in the hand, once, and not left in the ash heap", () => {
    const state = game();
    state.seats[0]!.hand.push({ id: "au", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising:basic:V1"], ["Alice", "play:Telepathic Vote Counting:basic:V1"]]);
    expect(cancelled(state)).toBe(true);
    expect(zonesOf(state, "au")).toEqual(["Alice.hand"]);
  });

  it("a card in play that granted the referendum (Anarch Revolt): stays in play, never in the hand, no discard", () => {
    const state = game();
    const revolt: PermanentInPlay = {
      card: { id: "ar", name: "Anarch Revolt" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: {}, tags: [],
    };
    state.seats[0]!.permanents.push(revolt);
    const handBefore = state.seats[0]!.hand.length;
    const engine = new VtesEngine(state, testRegistry);
    const call = engine.decision()!.options.map((o) => o.id).find((id) => id.startsWith("act:Anarch Revolt:ar:") && id.endsWith(":V1"));
    expect(call, "the in-play referendum is offered").toBeDefined();
    const seen = drive(engine, state, [["Alice", call!], ["Alice", "play:Telepathic Vote Counting:basic:V1"]]);
    expect(cancelled(state)).toBe(true);
    expect(zonesOf(state, "ar")).toEqual(["Alice.inPlay"]);
    // The cancel card was played from the hand (and replaced); nothing came back to make a discard necessary.
    expect(state.seats[0]!.hand.length).toBe(handBefore - 1);
    expect(seen.some((ids) => ids.some((id) => id.includes(":discardDown:")))).toBe(false);
  });

  it("a Charming Lobby call: the chosen political action card back in the hand once; the Lobby is not returned", () => {
    const state = game();
    state.seats[0]!.hand.push({ id: "cl", name: "Charming Lobby" }, { id: "au", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Charming Lobby:basic:V1:au:cl"], ["Alice", "play:Telepathic Vote Counting:basic:V1"]]);
    expect(cancelled(state)).toBe(true);
    expect(zonesOf(state, "au")).toEqual(["Alice.hand"]);
    expect(zonesOf(state, "cl")).not.toContain("Alice.hand");
  });
});
