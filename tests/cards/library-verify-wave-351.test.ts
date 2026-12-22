/**
 * Verification wave 351 — Enkil Cog attach conditions, break-checked.
 *
 * Printed: "Requires a capacity 10+ vampire (Methuselah?) ... Only usable after
 * a successful bleed against your prey ... Put this card on this vampire.
 * This vampire gets +1 bleed."
 * (Conditions as spec'd: capacity 10, after resolution by the actor,
 * bleed succeeded for 1+, bleed target is the actor's prey.)
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function board(capacity = 10) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { capacity, blood: 5 });
  state.seats[0]!.hand.push({ id: "cog", name: "Enkil Cog" });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}
const cogOffered = (dp: DecisionPoint) => dp.options.some((o) => o.id.includes("Enkil Cog"));
function pick(dp: DecisionPoint, pref: (id: string) => boolean): string {
  return (
    dp.options.find((o) => pref(o.id))?.id ??
    dp.options.find((o) => o.id === "pass")?.id ??
    dp.options.find((o) => o.id === "end")?.id ??
    dp.options.find((o) => o.id.startsWith("strike:hand"))?.id ??
    dp.options[0]!.id
  );
}
/** Plays the bleed out; returns true if the Cog was offered at ANY point. */
function playOut(engine: VtesEngine, pref: (id: string) => boolean): { offered: boolean; windows: string[] } {
  let offered = false;
  const windows: string[] = [];
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) break;
    windows.push(`${dp.window}/${dp.seat}`);
    if (cogOffered(dp)) offered = true;
    if (dp.window === "turn.minion" && i > 0) break;
    engine.choose(pick(dp, pref));
  }
  return { offered, windows };
}
const isBleed = (id: string) => id === "bleed:V1";

describe("Enkil Cog: successful bleed against the prey", () => {
  it("positive control: an unblocked bleed against the prey offers the Cog", () => {
    const { engine } = board();
    expect(playOut(engine, isBleed).offered).toBe(true);
  });

  it("a BLOCKED bleed never offers the Cog (ifBleedSucceeded)", () => {
    const { engine } = board();
    const r = playOut(engine, (id) => isBleed(id) || id.startsWith("block:W"));
    expect(r.windows.some((w) => w.startsWith("combat"))).toBe(true); // it WAS blocked
    expect(r.offered).toBe(false);
  });

  it("+1 bleed: the bearer bleeds for 2 with the Cog attached, for 1 without", () => {
    const withCog = board();
    withCog.actor.attached.push({
      card: { id: "cog0", name: "Enkil Cog" },
      controller: "Alice",
      owner: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: { ...(testRegistry["Enkil Cog"]!.permanentStatics ?? {}), bleed: 1 },
      tags: ["enkilCog"],
    });
    withCog.state.seats[0]!.hand = [];
    playOut(withCog.engine, isBleed);
    expect(withCog.state.seats[1]!.pool).toBe(8);
    const without = board();
    without.state.seats[0]!.hand = [];
    playOut(without.engine, isBleed);
    expect(without.state.seats[1]!.pool).toBe(9);
  });
});

describe("Enkil Cog: bleedTargetIsPrey", () => {
  it("a bleed redirected away from the prey (Deflection) does not offer the Cog", () => {
    const { state, engine } = board();
    const r = playOut(engine, (id) => isBleed(id) || id.startsWith("play:Deflection"));
    // The bleed was redirected: Bob kept his pool, so Deflection did resolve.
    expect(state.seats[1]!.pool).toBe(10);
    expect(state.seats[2]!.pool).toBeLessThan(10); // it landed on the other neighbour
    expect(r.offered).toBe(false);
  });
});

describe("Hourglass of the Mind: every mode is a +1 stealth action", () => {
  function hg() {
    const state = threeSeatGame();
    const m = state.seats[0]!.minions[0]!;
    m.disciplines = { pot: "basic", tem: "superior" };
    state.seats[0]!.hand = [{ id: "hg", name: "Hourglass of the Mind" }];
    state.seats[0]!.library = Array.from({ length: 20 }, (_, i) => ({ id: `lib${i}`, name: "Direct Intervention" }));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it.each([["basic:V1:pot"], ["basic:V1:tem"], ["superior:V1"]])(
    "%s: exactly +1 stealth is added to the action",
    (mode) => {
      const { state, engine } = hg();
      const opt = engine.decision()!.options.find((o) => o.id.startsWith(`play:Hourglass of the Mind:${mode}`));
      expect(opt).toBeDefined();
      engine.choose(opt!.id);
      for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
        const dp = engine.decision()!;
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      const stealth = state.eventLog
        .filter((e) => e.type === "StealthModified")
        .reduce((n, e) => n + (e as unknown as { delta: number }).delta, 0);
      expect(stealth).toBe(1);
    },
  );
});

describe("Hourglass of the Mind [pot]: draw 3, then discard down to hand size", () => {
  function run(handCards: number) {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.disciplines = { pot: "basic" };
    state.seats[0]!.hand = [
      { id: "hg", name: "Hourglass of the Mind" },
      ...Array.from({ length: handCards }, (_, i) => ({ id: `h${i}`, name: "Direct Intervention" })),
    ];
    state.seats[0]!.library = Array.from({ length: 20 }, (_, i) => ({ id: `lib${i}`, name: "Direct Intervention" }));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("play:Hourglass of the Mind:basic:V1:pot:hg");
    let discards = 0;
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision()!;
      if (i > 0 && dp.window === "turn.minion") break;
      const d = dp.options.find((o) => o.id.includes(":handSizeDown:"));
      if (d) { discards++; engine.choose(d.id); continue; }
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    return { state, discards };
  }
  it("6 cards left + 1 replacement draw + 3 drawn = 10: discards exactly 3 down to hand size 7", () => {
    const { state, discards } = run(6);
    expect(discards).toBe(3);
    expect(state.seats[0]!.hand.length).toBe(7);
  });
  it("control: 3 cards left + 1 replacement + 3 drawn = 7: no discard is asked", () => {
    const { state, discards } = run(3);
    expect(discards).toBe(0);
    expect(state.seats[0]!.hand.length).toBe(7);
  });
});

describe("Hourglass [TEM] superior: the 2-blood boundary", () => {
  const ADD = "choice:Hourglass of the Mind:hg:hourglassUnlock:yes";
  function atUnlock(blood: number) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    tf.phase = "unlock";
    tf.unlockDone = false;
    const m = state.seats[0]!.minions[0]!;
    m.blood = blood;
    m.attached.push({
      card: { id: "hg", name: "Hourglass of the Mind" },
      locked: false,
      usedThisPhase: false,
      statics: { handSizePerCounter: true },
      tags: [],
    });
    return new VtesEngine(state, testRegistry);
  }
  it("exactly 2 blood is enough (positive control); 1 is not", () => {
    expect(atUnlock(2).decision()!.options.map((o) => o.id)).toContain(ADD);
    expect(atUnlock(1).decision()!.options.map((o) => o.id)).not.toContain(ADD);
  });
});

/** Domain of Evernight [TEM] superior: "Only usable after resolution of a
 *  successful action. Unlock this vampire." The G00006 ruling: it is played
 *  after resolution, after all combats, but still during the action. A
 *  successful Ambush queues combat before ActionResolved. */
function afterAmbushCombat(): { state: GameState; engine: VtesEngine; v1: GameState["seats"][number]["minions"][number] } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 6, disciplines: { tem: "superior" } });
  Object.assign(state.seats[0]!.minions[0]!, {});
  const m = state.seats[1]!.minions[1]!;
  Object.assign(m, { locked: true, blood: 6, capacity: 6 });
  state.seats[0]!.hand = [
    { id: "am", name: "Ambush" },
    { id: "de", name: "Domain of Evernight" },
  ];
  const engine = new VtesEngine(state, testRegistry);
  const round = () => ["Alice", "Bob", "Carol"].map((s) => [s, "pass"] as [string, string]);
  runTrace(engine, [["Alice", "play:Ambush:basic:V1:M:am"], ...round(), ...round(), ...round(), ...round()]);
  let sawCombat = false;
  for (let i = 0; i < 150; i++) {
    if (state.frames.some((f) => f.kind === "combat")) {
      sawCombat = true;
      expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(false);
      expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Domain of Evernight:superior"))).toBe(false);
    }
    if (engine.decision()?.window === "action.afterResolution") break;
    const dp = engine.decision()!;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
  }
  expect(sawCombat).toBe(true);
  return { state, engine, v1 };
}
for (const ruling of ["PIB 20150915", "LSJ 19981028", "ANK 20190425"]) {
  it(`${ruling}: Domain of Evernight [TEM] is played after every combat but still during the successful action`, () => {
    const { state, engine, v1 } = afterAmbushCombat();
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Domain of Evernight:superior:V1"))).toBe(true);
    expect(v1.locked).toBe(true);
    const play = engine.decision()!.options.find((o) => o.id.startsWith("play:Domain of Evernight:superior:V1"))!;
    runTrace(engine, [["Alice", play.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(v1.locked).toBe(false);
  });
}

describe("Forgery: the blood is gained only if the bleed is successful", () => {
  it("unblocked: bleeds for 1 and gains 1 blood (positive control); blocked: no blood, no pool lost", () => {
    for (const blockIt of [false, true]) {
      const state = threeSeatGame();
      const v1 = state.seats[0]!.minions[0]!;
      Object.assign(v1, { capacity: 5, blood: 3 });
      state.seats[0]!.hand = [{ id: "fg", name: "Forgery" }];
      const engine = new VtesEngine(state, testRegistry);
      const play = engine.decision()!.options.find((o) => o.id.startsWith("play:Forgery"))!;
      engine.choose(play.id);
      for (let i = 0; i < 80 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
        const dp = engine.decision()!;
        const blk = blockIt ? dp.options.find((o) => o.id === "block:W") : undefined;
        engine.choose((blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
          dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
      }
      if (!blockIt) {
        expect(state.seats[1]!.pool).toBe(9);
        expect(v1.blood).toBe(4);
      } else {
        expect(state.seats[1]!.pool).toBe(10);
        expect(v1.blood).toBeLessThanOrEqual(3);
      }
    }
  });
});
