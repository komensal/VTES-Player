import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { vampireVotes, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Akunanse Kholo";

function minion(state: GameState, id: string): MinionState {
  const found = state.seats.flatMap((seat) => seat.minions).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no minion ${id}`);
  return found;
}

function referendum(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "referendum");
  if (frame?.kind !== "referendum") throw new Error("no referendum");
  return frame;
}

function game() {
  const state = threeSeatGame();
  const caller = minion(state, "V1");
  Object.assign(caller, { clan: "Akunanse", sect: "laibon", capacity: 5, blood: 3 });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", {
    clan: "Akunanse",
    sect: "laibon",
    capacity: 6,
    blood: 3,
  }));
  Object.assign(minion(state, "M"), { clan: "Akunanse", sect: "laibon", capacity: 4 });
  state.seats[0]!.hand.push(
    { id: "dc", name: "Domain Challenge" },
    { id: "kh", name: CARD },
  );
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "play:Domain Challenge:basic:V1:dc"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Akunanse Kholo (100034)", () => {
  it("is playable by a locked vampire only on the oldest eligible Akunanse and is worth 2 votes", () => {
    const { state, engine } = game();
    minion(state, "V2").locked = true;
    const plays = engine.decision()!.options.filter((option) => option.id.startsWith("play:Akunanse Kholo"));
    expect(plays.map((option) => option.id)).toEqual(["play:Akunanse Kholo:basic:V2:kh"]);
    runTrace(engine, [
      ["Alice", "play:Akunanse Kholo:basic:V2:kh"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(minion(state, "V2").title).toBe("akunanseKholo");
    expect(vampireVotes(state, referendum(state), minion(state, "V2")).votes).toBe(2);
  });

  it("moves whenever an older ready untitled Akunanse appears or its bearer stops being ready", () => {
    const { state, engine } = game();
    runTrace(engine, [
      ["Alice", "play:Akunanse Kholo:basic:V2:kh"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    minion(state, "M").capacity = 7;
    engine.decision();
    expect(minion(state, "M").title).toBe("akunanseKholo");
    expect(minion(state, "V2").title).toBeNull();
    expect(minion(state, "M").attached.some((entry) => entry.card.id === "kh")).toBe(true);

    minion(state, "M").inTorpor = true;
    engine.decision();
    expect(minion(state, "V2").title).toBe("akunanseKholo");
    expect(minion(state, "V2").attached.some((entry) => entry.card.id === "kh")).toBe(true);

    minion(state, "V2").inTorpor = true;
    engine.decision();
    expect(minion(state, "V1").title).toBe("akunanseKholo");
    expect(minion(state, "V1").attached.some((entry) => entry.card.id === "kh")).toBe(true);

    minion(state, "V1").inTorpor = true;
    engine.decision();
    expect(minion(state, "V1").attached.some((entry) => entry.card.id === "kh")).toBe(true);
  });

  it("cannot be used during an automatically passing referendum [PIB 20150105] [LSJ 19980107]", () => {
    const { state } = game();
    const card = state.seats[0]!.hand.find((candidate) => candidate.id === "kh")!;
    const rf = referendum(state);
    rf.autoPass = true;
    const options = testRegistry[CARD]!.options!(card, {
      state,
      seat: "Alice",
      turnSeat: "Alice",
      window: "referendum.polling",
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: rf,
      registry: testRegistry,
    });
    expect(options).toEqual([]);
  });
});
