import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const loc = (id: string, name: string): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"],
});

function arsonGame(target: "Bob" | "Alice" = "Bob") {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.blood = 3;
  const owner = target === "Bob" ? state.seats[1]! : state.seats[0]!;
  owner.permanents.push(loc("bl", "Elder Library"));
  state.seats[0]!.hand = [{ id: "ac", name: "Arson" }];
  state.seats[0]!.library.unshift({ id: "lib1", name: "Conditioning" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const arsonOpt = (e: VtesEngine) => ids(e).find((o) => o.startsWith("play:Arson") && o.includes("bl"))!;

describe("Arson (100094)", () => {
  it("LSJ 20101021: the replacement is drawn only when the action has ended, not while it is live", () => {
    const { state, engine } = arsonGame();
    runTrace(engine, [
      ["Alice", arsonOpt(engine)],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    // The action is still live: Arson left the hand and nothing replaced it.
    expect(state.frames.some((f) => f.kind === "action")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(false);
    expect(state.seats[0]!.hand.length).toBe(0);
  });

  it("LSJ 20101021: once the action has ended the replacement is drawn", () => {
    const { state, engine } = arsonGame();
    runTrace(engine, [
      ["Alice", arsonOpt(engine)],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "bl")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(true);
  });

  it("LSJ 20001120: blocked, it is still not replaced while the action runs (replaced when it ends)", () => {
    const { state, engine } = arsonGame();
    runTrace(engine, [
      ["Alice", arsonOpt(engine)],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const blockOpt = ids(engine).find((o) => o.startsWith("block:"));
    if (!blockOpt) throw new Error("no block offered: " + ids(engine).join(", "));
    runTrace(engine, [["Bob", blockOpt]]);
    expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(false);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "bl")).toBe(true);
    // Play the combat out: the card is replaced when the action ends.
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision()!;
      const pick = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id.startsWith("strike:")) ?? d.options[0]!;
      runTrace(engine, [[d.seat, pick.id]]);
    }
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "lib1")).toBe(true);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "bl")).toBe(true); // blocked: not burned
  });

  it("LSJ 20090324: an action directed at another Methuselah's card is directed at that Methuselah: only Bob (the controller) gets to block", () => {
    const { engine } = arsonGame();
    runTrace(engine, [
      ["Alice", arsonOpt(engine)],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"]
    ]);
    const d = engine.decision()!;
    expect(d.seat).toBe("Bob");
    expect(d.options.some((o) => o.id.startsWith("block:"))).toBe(true);
  });

  it("may burn the actor's OWN location, with no block attempt legal", () => {
    const { state, engine } = arsonGame("Alice");
    expect(arsonOpt(engine)).toBeDefined();
    runTrace(engine, [["Alice", arsonOpt(engine)]]);
    for (let i = 0; i < 20 && !state.eventLog.some((e) => e.type === "ActionAnnounced"); i++) {
      const dp = engine.decision()!;
      expect(dp.options.some((o) => o.id.startsWith("block:"))).toBe(false);
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    expect(state.eventLog.find((e) => e.type === "ActionAnnounced")).toMatchObject({ directed: false, target: null });
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      expect(dp.options.some((o) => o.id.startsWith("block:"))).toBe(false);
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "bl")).toBe(false);
  });
});

import { currentStealth } from "../../src/engine/index.ts";

describe("Atonement (100109) — the burn action", () => {
  function bobBurns(clan: string) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    const bearer = state.seats[0]!.minions.find((m) => m.id === "V1")!;
    bearer.attached.push({
      card: { id: "at", name: "Atonement" }, locked: false, usedThisPhase: false,
      statics: {}, tags: ["Atonement"], controller: "Alice",
    } as never);
    for (const m of state.seats[1]!.minions) m.clan = clan;
    const engine = new VtesEngine(state, testRegistry);
    const opt = ids(engine).find((o) => o.startsWith("act:Atonement:at"));
    return { state, engine, opt, bearer };
  }
  it("any vampire (another Methuselah's) is offered the burn action", () => {
    const { opt } = bobBurns("Toreador");
    expect(opt).toBeTruthy();
  });
  it("Followers of Set get -1 stealth during that action; other clans do not", () => {
    for (const [clan, expected] of [["Ministry", -1], ["Toreador", 0]] as const) {
      const { state, engine, opt } = bobBurns(clan);
      runTrace(engine, [["Bob", opt!]]);
      const af = state.frames.find((f) => f.kind === "action");
      expect(af).toBeTruthy();
      expect(currentStealth(state, (af as { actionId: string }).actionId)).toBe(expected);
    }
  });
  it("burning succeeds when unblocked", () => {
    const { state, engine, opt, bearer } = bobBurns("Toreador");
    runTrace(engine, [["Bob", opt!]]);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    expect(bearer.attached.some((p) => p.card.id === "at")).toBe(false);
  });
});

describe("Art Scam (100099) — stealth and clan requirement", () => {
  function scam(clan: string | null) {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.blood = 3;
    state.seats[0]!.minions[0]!.clan = clan;
    state.seats[0]!.hand = [{ id: "as", name: "Art Scam" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("is +1 stealth", () => {
    const { state, engine } = scam("Toreador antitribu");
    const opt = ids(engine).find((o) => o.startsWith("play:Art Scam"))!;
    runTrace(engine, [["Alice", opt], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = state.frames.find((f) => f.kind === "action") as { actionId: string };
    expect(currentStealth(state, af.actionId)).toBe(1);
  });
  it("negative: a vampire of another clan is not offered it", () => {
    const { engine } = scam("Toreador");
    expect(ids(engine).some((o) => o.startsWith("play:Art Scam"))).toBe(false);
  });
});

describe("Army of Rats (100093) — action", () => {
  it("is a +1 stealth action that puts the card in play on success; a ruling search found none", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.blood = 3;
    state.seats[0]!.minions[0]!.disciplines = { ani: "basic" };
    state.seats[0]!.hand = [{ id: "ar", name: "Army of Rats" }];
    const engine = new VtesEngine(state, testRegistry);
    const opt = ids(engine).find((o) => o.startsWith("play:Army of Rats"));
    expect(opt).toBeTruthy();
    runTrace(engine, [["Alice", opt!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = state.frames.find((f) => f.kind === "action") as { actionId: string };
    expect(currentStealth(state, af.actionId)).toBe(1);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "ar")).toBe(true);
  });
  it("negative: without Animalism it is not offered", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.disciplines = {};
    state.seats[0]!.hand = [{ id: "ar", name: "Army of Rats" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.startsWith("play:Army of Rats"))).toBe(false);
  });
});
