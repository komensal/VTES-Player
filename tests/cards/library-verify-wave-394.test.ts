/**
 * Verification wave 394 — Charming Lobby (100334), the two clauses wave 393
 * could not pin:
 *  - "…listed on a political action card in your hand (play that card) OR
 *    ALLOWED BY AN EFFECT IN PLAY" — a card in play that lets the vampire
 *    call a referendum (Black Forest Base) names the referendum;
 *  - RTR 20020501: an ally that plays [pre] cards "as a vampire" can play
 *    Lobby and call the referendum.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const THREE = (): Array<[string, string]> => [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function lobbyInPlay(sect: string, extra?: (s: GameState) => void) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { sect, blood: 4, disciplines: { pre: "basic" }, title: "bishop" });
  state.seats[0]!.permanents.push({
    card: { id: "L1", name: "Black Forest Base" },
    controller: "Alice",
    statics: {},
    tags: [],
  } as never);
  state.seats[0]!.hand = [{ id: "cl", name: "Charming Lobby" }];
  extra?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const ids = (engine: VtesEngine): string[] =>
  engine.decision()!.options.map((o) => o.id).filter((i) => i.startsWith("play:Charming Lobby"));

function refFrame(state: GameState) {
  const f = state.frames.find((x) => x.kind === "referendum");
  if (f?.kind !== "referendum") throw new Error("no referendum");
  return f;
}

describe("Charming Lobby — allowed by an effect in play", () => {
  it("offers the referendum of a card in play the vampire could call (Black Forest Base, Sabbat)", () => {
    const { engine } = lobbyInPlay("sabbat");
    expect(ids(engine)).toContain("play:Charming Lobby:basic:V1:@L1:cl");
  });

  it("negative space: a Camarilla vampire gets no Black Forest Base referendum (the card's own `who` gate)", () => {
    const { engine } = lobbyInPlay("camarilla");
    expect(ids(engine).some((i) => i.includes("@L1"))).toBe(false);
  });

  it("calling it runs the in-play card's own referendum: caller gains 2 pool, the location stays in play, Lobby is not 'played from hand'", () => {
    const { state, engine } = lobbyInPlay("sabbat");
    const pool = state.seats[0]!.pool;
    runTrace(engine, [
      ["Alice", "play:Charming Lobby:basic:V1:@L1:cl"],
      ...THREE(), ...THREE(), ...THREE(), ...THREE(),
    ]);
    const f = refFrame(state);
    expect(f.cardName).toBe("Black Forest Base");
    expect(f.fromCardInPlay).toBe(true);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "L1")).toBe(true);
    runTrace(engine, [["Alice", "vote:V1:for"]]);
    for (let i = 0; i < 12 && state.frames.some((x) => x.kind === "referendum"); i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    expect(state.seats[0]!.pool).toBe(pool + 2);
    // The grant is still in play, and was not CardBurned as if it were the nested hand card.
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "L1")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardBurned" && e.cardId === "L1")).toBe(false);
    // PIB 20110719: the NEXT referendum passes automatically.
    expect(state.autoPassNextReferendum).toBe(true);
  });
});

describe("Charming Lobby — RTR 20020501 ally as a vampire", () => {
  const build = (disciplines: Record<string, string>): { state: GameState; engine: VtesEngine } => {
    const state = threeSeatGame();
    state.seats[0]!.minions = [
      makeMinion("A1", "Alice", { kind: "ally", blood: 5, disciplines } as Partial<MinionState>),
    ];
    state.seats[0]!.hand = [{ id: "cl", name: "Charming Lobby" }, { id: "au", name: "Anarchist Uprising" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  };

  it("RTR 20020501: an ally playing as a vampire calls the referendum of a political action card in hand", () => {
    const { state, engine } = build({ pre: "basic" });
    expect(ids(engine)).toContain("play:Charming Lobby:basic:A1:au:cl");
    runTrace(engine, [
      ["Alice", "play:Charming Lobby:basic:A1:au:cl"],
      ...THREE(), ...THREE(), ...THREE(), ...THREE(),
    ]);
    const f = refFrame(state);
    expect(f.cardName).toBe("Anarchist Uprising");
    expect(f.callingMinion).toBe("A1");
  });

  it("negative control: an ally with no [pre] to play as a vampire is not offered Lobby", () => {
    const { engine } = build({});
    expect(ids(engine)).toEqual([]);
  });
});

describe("Childling Muse (100338) — no rulings printed; every clause of the text pinned", () => {
  // "Changeling with 1 life. This Malkavian gets +1 bleed." (+1 bleed and the
  // Malkavian requirement are pinned in legacy-minions.test.ts, with their
  // negative controls.)
  it("employing it puts a changeling retainer with 1 life on the Malkavian", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.clan = "Malkavian";
    state.seats[0]!.hand.push({ id: "cm1", name: "Childling Muse" });
    const engine = new VtesEngine(state, testRegistry);
    const id = engine.decision()!.options.map((o) => o.id).find((i) => i.startsWith("play:Childling Muse"))!;
    expect(id).toBeDefined();
    runTrace(engine, [
      ["Alice", id],
      ...THREE(), ...THREE(), ...THREE(), ...THREE(),
    ]);
    const att = state.seats[0]!.minions[0]!.attached.find((p) => p.card.name === "Childling Muse");
    expect(att).toBeDefined();
    expect(att!.life).toBe(1);
    expect(att!.tags).toContain("changeling");
  });
});

describe("Charming Lobby — in-play referendum cost (ANK 20220704, rules-judge opus SURE)", () => {
  // War of Ages in play: "…call a referendum to burn this card as a +1 stealth
  // political action that costs 1 pool." Lobby names that referendum: the
  // grant's requirements and cost apply as normal.
  const build = (pool: number) =>
    lobbyInPlay("sabbat", (s) => {
      s.seats[0]!.permanents = [];
      s.seats[1]!.permanents.push({
        card: { id: "W1", name: "War of Ages" },
        controller: "Bob",
        statics: {},
        tags: ["War of Ages"],
      } as never);
      s.seats[0]!.pool = pool;
    });

  it("offered and burns 1 pool when the pool can pay it", () => {
    const { state, engine } = build(5);
    expect(ids(engine)).toContain("play:Charming Lobby:basic:V1:@W1:cl");
    runTrace(engine, [
      ["Alice", "play:Charming Lobby:basic:V1:@W1:cl"],
      ...THREE(), ...THREE(), ...THREE(), ...THREE(),
    ]);
    expect(refFrame(state).cardName).toBe("War of Ages");
    expect(state.seats[0]!.pool).toBe(4);
  });

  it("negative control: not offered with 0 pool (cost unpayable)", () => {
    const { engine } = build(0);
    expect(ids(engine).some((i) => i.includes("@W1"))).toBe(false);
  });
});
