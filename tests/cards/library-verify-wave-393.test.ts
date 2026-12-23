/**
 * Verification wave 393 — Charming Lobby (100334): one named test per ruling
 * id printed for the card (`rules:lookup`), written from the RULING's
 * sentence. Test names begin with the ruling id.
 *
 * Not covered here (filed in hard-cases.md, so the card is NOT ticked):
 *  - "or allowed by an effect in play" (printed clause) — Lobby only offers
 *    hand cards;
 *  - RTR 20020501 — an ally playing Lobby "as a vampire" cannot call it.
 */

import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { referendumOpenToPlay } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function lobbyGame(hand: Array<[string, string]>, setup?: (s: GameState) => void) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = { pre: "basic" };
  v1.blood = 3;
  state.seats[0]!.hand = [{ id: "cl", name: "Charming Lobby" }, ...hand.map(([id, name]) => ({ id, name }))];
  setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function aliceLobbyIds(engine: VtesEngine): string[] {
  const dp = engine.decision()!;
  return dp.options.map((o) => o.id).filter((i) => i.startsWith("play:Charming Lobby"));
}

const THREE_PASSES = (first: string): Array<[string, string]> =>
  first === "Alice"
    ? [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]
    : [[first, "pass"], ["Carol", "pass"], ["Alice", "pass"]];

/** Alice plays Lobby and every window passes until the referendum frame is up. */
function playLobby(engine: VtesEngine, id: string): void {
  runTrace(engine, [
    ["Alice", id],
    ...THREE_PASSES("Alice"), // as played
    ...THREE_PASSES("Alice"), // announce
    ...THREE_PASSES("Alice"), // A
    ...THREE_PASSES("Alice"), // C → resolve
  ]);
}

function count(state: GameState, type: string): number {
  return state.eventLog.filter((e) => e.type === type).length;
}

describe("Charming Lobby (100334) — rulings", () => {
  it("RTR 19991001: the political action card is announced with the action — it must be in hand, and Lobby is replaced after", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    const ids = aliceLobbyIds(engine);
    expect(ids).toContain("play:Charming Lobby:basic:V1:au:cl");
    // Lobby is never its own target.
    expect(ids.some((i) => i.includes(":cl:cl"))).toBe(false);
    // Positive control for the negative: no political action card in hand, no Lobby.
    const bare = lobbyGame([]);
    expect(aliceLobbyIds(bare.engine)).toEqual([]);
    playLobby(engine, "play:Charming Lobby:basic:V1:au:cl");
    expect(state.seats[0]!.hand.some((c) => c.id === "cl")).toBe(false);
  });

  it("LSJ 20101210: the chosen card is named when Lobby is played (before it is replaced); a card that is not a political action card cannot be named", () => {
    const { engine } = lobbyGame([["au", "Anarchist Uprising"], ["ps", "Preternatural Strength"]]);
    const ids = aliceLobbyIds(engine);
    expect(ids.some((i) => i.includes(":au:"))).toBe(true);
    expect(ids.some((i) => i.includes(":ps:"))).toBe(false);
  });

  it("LSJ 19980107: the automatically-passing referendum is never opened to play and tallies no votes", () => {
    expect(referendumOpenToPlay({ autoPass: true, votes: [] } as never)).toBe(false);
    expect(referendumOpenToPlay({ autoPass: false, votes: [] } as never)).toBe(true);

    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    playLobby(engine, "play:Charming Lobby:basic:V1:au:cl");
    runTrace(engine, [["Alice", "vote:caller:for"], ...THREE_PASSES("Alice")]);
    expect(state.autoPassNextReferendum).toBe(true);

    const turn = state.frames.find((f) => f.kind === "turn");
    if (turn?.kind !== "turn") throw new Error("no turn");
    turn.seat = "Bob";
    turn.phase = "minion";
    state.seats[1]!.hand.push({ id: "dc", name: "Domain Challenge" });
    // A card usable only during a referendum, in the hands of everyone.
    state.seats[0]!.hand.push({ id: "eh", name: "Echo of Harmonies" });
    state.seats[0]!.minions[0]!.disciplines = { pre: "basic" };
    const windows: string[] = [];
    runTrace(engine, [["Bob", "play:Domain Challenge:basic:W:dc"]]);
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) break;
      windows.push(dp.window);
      expect(dp.options.some((o) => o.id.startsWith("play:Echo of Harmonies") && state.frames.some((f) => f.kind === "referendum" && f.step === "polling"))).toBe(false);
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      if (count(state, "ReferendumResolved") === 2) break;
    }
    const resolved = state.eventLog.filter((e) => e.type === "ReferendumResolved");
    expect(resolved).toHaveLength(2);
    // "Effects that operate on the number of votes it passed by have no effect":
    // it passed by nothing — no votes were cast either way.
    expect(resolved[1]).toMatchObject({ passed: true, votesFor: 0, votesAgainst: 0 });
    expect(state.eventLog.filter((e) => e.type === "VoteCast")).toHaveLength(1);
  });

  it("PIB 20110719: the next referendum passes automatically even when ANOTHER Methuselah's vampire calls it", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    playLobby(engine, "play:Charming Lobby:basic:V1:au:cl");
    runTrace(engine, [["Alice", "vote:caller:for"], ...THREE_PASSES("Alice")]);
    const turn = state.frames.find((f) => f.kind === "turn");
    if (turn?.kind !== "turn") throw new Error("no turn");
    turn.seat = "Bob";
    turn.phase = "minion";
    state.seats[1]!.hand.push({ id: "dc", name: "Domain Challenge" });
    runTrace(engine, [
      ["Bob", "play:Domain Challenge:basic:W:dc"],
      ...THREE_PASSES("Bob"), ...THREE_PASSES("Bob"), ...THREE_PASSES("Bob"), ...THREE_PASSES("Bob"),
    ]);
    const last = state.eventLog.filter((e) => e.type === "ReferendumResolved").at(-1);
    expect(last).toMatchObject({ passed: true, votesFor: 0, votesAgainst: 0 });
    // Control: a third referendum is polled normally (the effect was consumed).
    expect(state.autoPassNextReferendum).toBeUndefined();
  });

  it("ANK 20201029: cards played 'as if from hand' (Echo of Harmonies) cannot be named — only cards IN HAND", () => {
    // A political action card in the ASH HEAP (the thing Echo plays from) is not offered...
    const ash = lobbyGame([], (s) => {
      s.seats[0]!.ashHeap = [{ id: "au", name: "Anarchist Uprising" }];
    });
    expect(aliceLobbyIds(ash.engine)).toEqual([]);
    // ...the same card in hand is (positive control).
    const hand = lobbyGame([["au", "Anarchist Uprising"]]);
    expect(aliceLobbyIds(hand.engine)).toContain("play:Charming Lobby:basic:V1:au:cl");
  });

  it("ANK 20220704: the card is considered played only when the action reaches successful resolution", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    runTrace(engine, [
      ["Alice", "play:Charming Lobby:basic:V1:au:cl"],
      ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"),
    ]);
    // Before resolution: announced, still in hand, not played.
    expect(state.seats[0]!.hand.some((c) => c.id === "au")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "au")).toBe(false);
    runTrace(engine, THREE_PASSES("Alice")); // C → resolve
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "au")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "au")).toBe(false);
  });

  it("ANK 20180925-2: the chosen card is in hand when Lobby is played — not shown, so it stays an ordinary hand card until resolution", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    runTrace(engine, [["Alice", "play:Charming Lobby:basic:V1:au:cl"]]);
    expect(state.seats[0]!.hand.some((c) => c.id === "au")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "cl")).toBe(false);
  });

  it("LSJ 20100130: if the action fails (blocked) the political action card stays in hand", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]], (s) => {
      s.seats[1]!.minions.find((m) => m.id === "M")!.attached.push({
        card: { id: "bike", name: "Sport Bike" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: 1 },
        tags: ["equipment"],
      });
    });
    runTrace(engine, [
      ["Alice", "play:Charming Lobby:basic:V1:au:cl"],
      ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"),
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(count(state, "ReferendumCalled")).toBe(0);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "au")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "au")).toBe(true);
  });

  it("LSJ 20090113-3: the chosen card cannot be cancelled as it is played (Direct Intervention is offered against Lobby, never against the nested card)", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]], (s) => {
      s.seats[1]!.hand.push({ id: "di", name: "Direct Intervention" });
    });
    runTrace(engine, [["Alice", "play:Charming Lobby:basic:V1:au:cl"]]);
    // Positive control: Bob may cancel the LOBBY as it is played.
    const asPlayed = engine.decision()!;
    const bobAsked = asPlayed.seat === "Alice" ? null : asPlayed;
    let offeredAgainstLobby = false;
    let guard = 0;
    while (!state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "au") && guard++ < 40) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("play:Direct Intervention"))) offeredAgainstLobby = true;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    void bobAsked;
    expect(offeredAgainstLobby).toBe(true);
    // From the moment the nested card is played, no one is offered a cancel.
    let offeredAgainstNested = false;
    for (let i = 0; i < 12 && count(state, "ReferendumResolved") === 0; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Direct Intervention"))) offeredAgainstNested = true;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offeredAgainstNested).toBe(false);
  });

  it("ANK 20201029-2: with Delaying Tactics the political card goes back to hand and other minions are barred from Lobby — see library-verify-wave-300 (7401.100519), which asserts both", () => {
    // Ruling ids ANK 20201029-2 and LSJ 20030426 are pinned by that test;
    // here only the precondition: the nested card is NOT in the ash heap
    // before the referendum resolves, so there is something to retrieve.
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    playLobby(engine, "play:Charming Lobby:basic:V1:au:cl");
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "au") ?? false).toBe(false);
    expect(state.frames.some((f) => f.kind === "referendum" && f.cardInstanceId === "au")).toBe(true);
  });

  it("LSJ 20030426: Lobby itself goes to the ash heap (it was played), the nested card does not until the referendum resolves", () => {
    const { state, engine } = lobbyGame([["au", "Anarchist Uprising"]]);
    playLobby(engine, "play:Charming Lobby:basic:V1:au:cl");
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "cl")).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "au") ?? false).toBe(false);
  });

  it("LSJ 20100819: the nested card's requirements apply — Empires Fall (requires a Sabbat vampire) is offered to a Sabbat vampire only", () => {
    const no = lobbyGame([["ef", "Empires Fall"]]);
    expect(aliceLobbyIds(no.engine)).toEqual([]);
    const yes = lobbyGame([["ef", "Empires Fall"]], (s) => {
      s.seats[0]!.minions[0]!.sect = "sabbat";
    });
    expect(aliceLobbyIds(yes.engine)).toContain("play:Charming Lobby:basic:V1:ef:cl");
  });

  it("ANK 20220704: the nested card's cost applies and is paid at resolution — Reckless Agitation (2 blood) needs 2 blood and burns it when played", () => {
    const poor = lobbyGame([["ra", "Reckless Agitation"]], (s) => {
      s.seats[0]!.minions[0]!.sect = "anarch";
      s.seats[0]!.minions[0]!.blood = 1;
    });
    expect(aliceLobbyIds(poor.engine)).toEqual([]);
    const rich = lobbyGame([["ra", "Reckless Agitation"]], (s) => {
      s.seats[0]!.minions[0]!.sect = "anarch";
    });
    expect(aliceLobbyIds(rich.engine)).toContain("play:Charming Lobby:basic:V1:ra:cl");
    const v1 = rich.state.seats[0]!.minions[0]!;
    runTrace(rich.engine, [
      ["Alice", "play:Charming Lobby:basic:V1:ra:cl"],
      ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"),
    ]);
    expect(v1.blood).toBe(3); // announced: nothing paid yet
    runTrace(rich.engine, THREE_PASSES("Alice"));
    expect(v1.blood).toBe(1); // resolved: 2 blood burned
  });

  it("LSJ 20100819: a once-per-game card already called cannot be named (Ancient Influence), same as Bujo", () => {
    const fresh = lobbyGame([["ai", "Ancient Influence"]], (s) => {
      s.seats[0]!.minions[0]!.sect = "camarilla";
      s.seats[0]!.minions[0]!.title = "prince";
    });
    const before = aliceLobbyIds(fresh.engine);
    expect(before).toContain("play:Charming Lobby:basic:V1:ai:cl");
    const used = lobbyGame([["ai", "Ancient Influence"]], (s) => {
      s.seats[0]!.minions[0]!.sect = "camarilla";
      s.seats[0]!.minions[0]!.title = "prince";
      s.eventLog.push({ type: "CardPlayed", cardId: "old", name: "Ancient Influence", seat: "Bob", minion: null, mode: null } as never);
    });
    expect(aliceLobbyIds(used.engine)).toEqual([]);
  });

  it("LSJ 20091021: the nested card's cost is not a cost of the action — Ravnos Carnival's counters are not spent on it", () => {
    const { state, engine } = lobbyGame([["ra", "Reckless Agitation"]], (s) => {
      const v1 = s.seats[0]!.minions[0]!;
      v1.clan = "Ravnos";
      v1.sect = "anarch";
      s.seats[0]!.permanents.push({
        card: { id: "rc", name: "Ravnos Carnival" },
        locked: false,
        usedThisPhase: false,
        usedThisTurn: false,
        counters: 3,
        statics: {},
        tags: [],
      } as never);
    });
    runTrace(engine, [
      ["Alice", "play:Charming Lobby:basic:V1:ra:cl"],
      ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"), ...THREE_PASSES("Alice"),
    ]);
    const carnival = state.seats[0]!.permanents.find((p) => p.card.id === "rc");
    expect(carnival?.counters).toBe(3);
    expect(state.seats[0]!.minions[0]!.blood).toBe(1);
  });

  it("TOM 19950921: a blood hunt is not a referendum called by a vampire — the Lobby auto-pass is kept for the next one", () => {
    const state = threeSeatGame();
    state.autoPassNextReferendum = true;
    state.seats[0]!.minions.push(makeMinion("H", "Alice"));
    const engine = new VtesEngine(state, testRegistry);
    (engine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    const rf = state.frames.find((f) => f.kind === "referendum");
    if (rf?.kind !== "referendum") throw new Error("no blood hunt");
    expect(rf.autoPass).toBeUndefined();
    expect(state.autoPassNextReferendum).toBe(true);
  });

  it("ANK 20220704 / LSJ 20070927 / LSJ 20050407: Lobby is a political action but not a political action card — a second Lobby cannot be named", () => {
    const { engine } = lobbyGame([["cl2", "Charming Lobby"]]);
    expect(aliceLobbyIds(engine)).toEqual([]);
  });

  it("LSJ 20100725 / LSJ 20100303 / ANK 20180817: the nested card's requirement is not a requirement of the Lobby action", () => {
    // Eat the Rich requires an Anarch. Lobby itself requires none: an
    // Anarch-only follow-up (CrimethInc., 'a successful action requiring an
    // Anarch') is therefore not usable after it.
    const { state, engine } = lobbyGame([["er", "Eat the Rich"]], (s) => {
      s.seats[0]!.minions[0]!.sect = "anarch";
      s.seats[0]!.hand.push({ id: "ci", name: "CrimethInc." });
    });
    expect(aliceLobbyIds(engine)).toContain("play:Charming Lobby:basic:V1:er:cl");
    const seen: string[] = [];
    runTrace(engine, [["Alice", "play:Charming Lobby:basic:V1:er:cl"]]);
    for (let i = 0; i < 24; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window.includes("afterResolution") || dp.options.some((o) => o.id.startsWith("play:CrimethInc"))) seen.push(...dp.options.map((o) => o.id));
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      if (state.eventLog.some((e) => e.type === "ReferendumCalled")) break;
    }
    expect(seen.some((i) => i.startsWith("play:CrimethInc"))).toBe(false);
  });
});
