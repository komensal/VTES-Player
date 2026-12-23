// Wave 387: "+1 stealth political action" printed on Charming Lobby (3.334)
// and Bujo (3.265) was missing from both specs (effects: []).
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function lobbyStealth(withLobby: boolean, mode: "basic" | "superior"): number {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = { pre: mode };
  v1.blood = 3;
  state.seats[0]!.hand = [
    { id: "cl", name: "Charming Lobby" },
    { id: "au", name: "Anarchist Uprising" },
  ];
  const engine = new VtesEngine(state, testRegistry);
  if (withLobby) {
    runTrace(engine, [
      ["Alice", `play:Charming Lobby:${mode}:V1:au:cl`],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
  }
  const ev = state.eventLog.find((e) => e.type === "ActionAnnounced");
  if (!ev || ev.type !== "ActionAnnounced") throw new Error("no action announced");
  return currentStealth(state, ev.actionId);
}

describe("Charming Lobby (100334) +1 stealth political action", () => {
  it("basic: announced with +1 stealth", () => {
    expect(lobbyStealth(true, "basic")).toBe(1);
  });
  it("superior: announced with +1 stealth", () => {
    expect(lobbyStealth(true, "superior")).toBe(1);
  });
});
