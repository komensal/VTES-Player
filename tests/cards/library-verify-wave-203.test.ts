/**
 * Wave 203 — Archon (100084) and Beyond Reproach (100158) assertions.
 * Rulings read from `npm run rules:lookup`:
 *   Archon: RTR 20030519, LSJ 19980225, LSJ 19970707 (hard-cases.md —
 *   no-blood block, waiting for the owner), LSJ 20100909, LSJ 20080604.
 *   Beyond Reproach: no rulings in the snapshot.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function inPlay(cardId: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name]!;
  const aura = cardSpecs.find((sp) => sp.name === name)?.permanent?.aura;
  return {
    card: { id: cardId, name }, controller, locked: false, usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) }, tags: [...(h.permanentTags ?? [])],
    ...(aura ? { aura } : {}),
  };
}
const attach = (s: GameState, minion: string, cardId: string, name: string, controller: string): void => {
  find(s, minion).attached.push(inPlay(cardId, name, controller));
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const has = (e: VtesEngine, prefix: string): boolean => ids(e).some((i) => i.startsWith(prefix));

function archonBearer(copies: number): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "camarilla", title: "prince", blood: 4 });
  for (let i = 0; i < copies; i++) attach(state, "V1", `ar${i + 1}`, "Archon", "Alice");
  return state;
}

/** Answer pass until the action/combat frames have settled. */
function settle(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay")) return;
    const o = ids(engine);
    const pick = o.includes("pass") ? "pass" : o[0]!;
    engine.choose(pick);
  }
  throw new Error("did not settle");
}

describe("Archon (100084) rulings", () => {
  it("RTR 20030519: each copy provides its own rush, usable once per copy", () => {
    const state = archonBearer(2);
    const engine = new VtesEngine(state, testRegistry);
    expect(has(engine, "act:Archon:ar1:rush:V1:")).toBe(true);
    expect(has(engine, "act:Archon:ar2:rush:V1:")).toBe(true);
    runTrace(engine, [["Alice", "act:Archon:ar1:rush:V1:N"]]);
    settle(engine, state);
    // The bearer unlocks during the minion phase and acts again.
    find(state, "V1").locked = false;
    if (state.frames[0]!.kind === "turn") expect(state.frames[0]!.seat).toBe("Alice");
    expect(has(engine, "act:Archon:ar1:rush:")).toBe(false);
    expect(has(engine, "act:Archon:ar2:rush:V1:")).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("act:Archon:ar2:rush:V1:"))!]]);
    settle(engine, state);
    find(state, "V1").locked = false;
    expect(has(engine, "act:Archon:ar1:rush:")).toBe(false);
    expect(has(engine, "act:Archon:ar2:rush:")).toBe(false);
  });

  it("RTR 20030519 (negative): a bearer without Archon has no such rush", () => {
    const state = threeSeatGame();
    const engine = new VtesEngine(state, testRegistry);
    expect(has(engine, "act:Archon")).toBe(false);
  });

  /** Alice bleeds with V1 (carrying `copies` Archons); Bob blocks with M/W. */
  function blockGame(copies: number, blood: number): { state: GameState; engine: VtesEngine } {
    const state = archonBearer(copies);
    find(state, "M").blood = blood;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    return { state, engine };
  }

  it("LSJ 19980225: burn blood effects are cumulative — two copies burn 2, one burns 1", () => {
    const one = blockGame(1, 5);
    one.engine.choose("block:M");
    expect(find(one.state, "M").blood).toBe(4);
    const two = blockGame(2, 5);
    two.engine.choose("block:M");
    expect(find(two.state, "M").blood).toBe(3);
  });

  it("LSJ 19980225 (negative): with no Archon the blocker burns nothing", () => {
    const none = blockGame(0, 5);
    none.engine.choose("block:M");
    expect(find(none.state, "M").blood).toBe(5);
  });

  it("LSJ 19970707: zero blood still blocks; two copies take only the blood available", () => {
    const empty = blockGame(1, 0);
    empty.engine.choose("block:M");
    expect(find(empty.state, "M").blood).toBe(0);
    expect(empty.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(true);
    const short = blockGame(2, 1);
    short.engine.choose("block:M");
    expect(find(short.state, "M").blood).toBe(0);
    expect(short.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(true);
  });

  it("LSJ 20100909: the rush and the burn referendum are not cross-restrictive", () => {
    const state = archonBearer(1);
    const engine = new VtesEngine(state, testRegistry);
    expect(has(engine, "act:Archon:ar1:vote:V1")).toBe(true);
    expect(has(engine, "act:Archon:ar1:rush:V1:")).toBe(true);
    runTrace(engine, [["Alice", "act:Archon:ar1:rush:V1:N"]]);
    settle(engine, state);
    find(state, "V1").locked = false;
    // Having used the rush this turn, the same vampire may still call the burn.
    expect(has(engine, "act:Archon:ar1:vote:V1")).toBe(true);
  });

  // LSJ 20080604: not applicable — Archon prints no action requirement
  // (the printed "requires a prince or justicar" is for playing the card,
  // and the granted rush requires nothing).
});

describe("Beyond Reproach (100158) — referendum fixtures", () => {
  /** Alice's prince PR calls Camarilla Threat; her primogen V1 may vote. */
  function referendum(withBeyondReproach: boolean): { state: GameState; engine: VtesEngine; offered: string[] } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "camarilla", title: "primogen" });
    state.seats[0]!.minions.push(makeMinion("PR", "Alice", { sect: "camarilla", title: "prince", capacity: 6 }));
    state.seats[0]!.hand.push({ id: "ct", name: "Camarilla Threat" });
    if (withBeyondReproach) state.seats[1]!.permanents.push(inPlay("br", "Beyond Reproach", "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Camarilla Threat:basic:PR:ct"]]);
    const offered: string[] = [];
    for (let i = 0; i < 60 && !state.eventLog.some((e) => e.type === "ReferendumResolved"); i++) {
      const o = ids(engine);
      offered.push(...o);
      const vote = o.find((x) => x.startsWith("vote:") && x.endsWith(":for"));
      engine.choose(vote ?? (o.includes("pass") ? "pass" : o[0]!));
    }
    return { state, engine, offered };
  }
  const resolved = (state: GameState) => {
    const e = state.eventLog.find((x) => x.type === "ReferendumResolved");
    if (!e || e.type !== "ReferendumResolved") throw new Error("no referendum resolved");
    return e;
  };

  it("without the card: prince 2 votes + primogen 1 vote", () => {
    const { state } = referendum(false);
    const r = resolved(state);
    expect(r.votesByMinion?.["PR"]).toBe(2);
    expect(r.votesByMinion?.["V1"]).toBe(1);
    expect(r.votesFor).toBe(4); // 2 + 1 + the caller's own 1 vote
  });

  it("with the card: the primogen gets one less vote (0), the prince is untouched", () => {
    const { state, offered } = referendum(true);
    const r = resolved(state);
    expect(r.votesByMinion?.["PR"]).toBe(2);
    expect(r.votesByMinion?.["V1"] ?? 0).toBe(0);
    expect(r.votesFor).toBe(3); // 2 + 0 + the caller's own 1 vote
    expect(offered).not.toContain("vote:V1:for");
  });

  it("any vampire may call the burn referendum as a +1 stealth political action", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { sect: "sabbat" });
    state.seats[0]!.permanents.push(inPlay("br", "Beyond Reproach", "Alice"));
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") { tf.phase = "minion"; tf.seat = "Bob"; }
    const engine = new VtesEngine(state, testRegistry);
    expect(has(engine, "act:Beyond Reproach:br:vote:W")).toBe(true);
    const spec = cardSpecs.find((sp) => sp.name === "Beyond Reproach")!;
    expect(spec.permanent?.vulnerableTo).toMatchObject({ via: "politicalAction", stealth: 1 });
    expect(spec.permanent?.vulnerableTo?.who).toBeUndefined();
    state.seats[1]!.minions.push(makeMinion("AL", "Bob", { kind: "ally", clan: null }));
    expect(has(new VtesEngine(state, testRegistry), "act:Beyond Reproach:br:vote:AL")).toBe(false);
  });
});
