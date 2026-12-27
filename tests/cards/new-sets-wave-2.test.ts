/**
 * Secrets of New York / Brazil, wave 2 — paid boosts, bleed and referendum
 * riders, block bar, "as if he were a prince". Text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { VtesEngine } from "../../src/engine/index.ts";
import { currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { makeMinion, runTrace } from "../engine/fixtures.ts";
import {
  TO_POLLING, actionOf, actorOf, bobOf, find, give, has, offer, politicalGame, resolveReferendum, seek, start, step,
} from "./new-sets-helpers.ts";

describe("Addison Payne — plays cards requiring a prince as if he were a prince", () => {
  const spec = cardSpecs.find((s) => s.name === "Beyond Reproach")!;
  it("meets a prince requirement without the title", () => {
    const { state } = start("bleed", () => {});
    const addison = give(actorOf(state), "Addison Payne (G6)");
    addison.title = "primogen";
    expect(meetsRequirements(addison, spec)).toBe(true);
  });
  it("a plain primogen does not (negative space)", () => {
    const { state } = start("bleed", () => {});
    const plain = actorOf(state);
    plain.title = "primogen";
    expect(meetsRequirements(plain, spec)).toBe(false);
  });
  it("does not pretend to be any other title", () => {
    const justicarOnly = { requiresTitle: ["justicar"] } as typeof spec;
    const { state } = start("bleed", () => {});
    const addison = give(actorOf(state), "Addison Payne (G6)");
    addison.title = "primogen";
    expect(meetsRequirements(addison, justicarOnly)).toBe(false);
  });
});

describe("Bruxa Branca — once each turn, +1 intercept for the current action", () => {
  it("is offered to her when she blocks, free of charge, and works", () => {
    const { state, engine } = start("hunt", (s) => give(bobOf(s), "Bruxa Branca (G7)"));
    const dp = seek(engine, has(":boost:0:"), bobOf(state).id)!;
    expect(dp.seat).toBe("Bob");
    const before = currentIntercept(state, actionOf(state).actionId, bobOf(state).id);
    const blood = bobOf(state).blood;
    step(engine, offer(dp, ":boost:0:"));
    expect(currentIntercept(state, actionOf(state).actionId, bobOf(state).id)).toBe(before + 1);
    expect(bobOf(state).blood).toBe(blood);
  });
  it("only once a turn", () => {
    const { state, engine } = start("hunt", (s) => give(bobOf(s), "Bruxa Branca (G7)"));
    step(engine, offer(seek(engine, has(":boost:0:"), bobOf(state).id)!, ":boost:0:"));
    expect(offer(engine.decision()!, ":boost:0:")).toBeUndefined();
  });
  it("is not offered when someone else blocks", () => {
    const { engine } = start("hunt", (s) => give(actorOf(s), "Bruxa Branca (G7)"));
    expect(seek(engine, has(":boost:0:"))).toBeNull();
  });
});

describe("Hope — during a bleed action, burn 1 blood for +1 stealth or +1 bleed", () => {
  it("buys stealth only when a block needs beating", () => {
    const { state, engine } = start("bleed", (s) => give(actorOf(s), "Hope (G7)"));
    const dp = seek(engine, has(":boost:0:"), bobOf(state).id)!;
    const before = currentStealth(state, actionOf(state).actionId);
    step(engine, offer(dp, ":boost:0:"));
    expect(currentStealth(state, actionOf(state).actionId)).toBe(before + 1);
    expect(actorOf(state).blood).toBe(3);
  });
  it("buys +1 bleed, and can do so again for another blood", () => {
    const { state, engine } = start("bleed", (s) => give(actorOf(s), "Hope (G7)"));
    const dp = seek(engine, has(":boost:1:"))!;
    const before = currentBleed(state, actionOf(state));
    step(engine, offer(dp, ":boost:1:"));
    expect(currentBleed(state, actionOf(state))).toBe(before + 1);
    expect(actorOf(state).blood).toBe(3);
    step(engine, offer(engine.decision()!, ":boost:1:"));
    expect(currentBleed(state, actionOf(state))).toBe(before + 2);
  });
  it("offers nothing in a hunt (negative space)", () => {
    const { engine } = start("hunt", (s) => { give(actorOf(s), "Hope (G7)"); actorOf(s).blood = 0; });
    expect(seek(engine, (d) => has(":boost:")(d))).toBeNull();
  });
});

describe("Julia Sowinski — a successful bleed banks +1 transfer for the turn", () => {
  function turn(blocked: boolean, kind: "bleed" | "hunt" = "bleed") {
    const { state, engine } = start(kind, (s) => give(actorOf(s), "Julia Sowinski (G6)"));
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const block = blocked ? dp.options.find((o) => o.id === `block:${bobOf(state).id}`) : undefined;
      step(engine, block?.id);
    }
    return Object.assign(state, { __engine: engine });
  }
  const bonus = (s: ReturnType<typeof turn>) => (s.frames[0] as { bonusTransfers?: number }).bonusTransfers ?? 0;
  it("one banked transfer after an unblocked bleed", () => {
    expect(bonus(turn(false))).toBe(1);
  });
  it("none when the bleed is blocked, or for a hunt", () => {
    expect(bonus(turn(true))).toBe(0);
    expect(bonus(turn(false, "hunt"))).toBe(0);
  });
  it("is added to the transfers granted at the influence phase", () => {
    const state = turn(false) as ReturnType<typeof turn> & { __engine: VtesEngine };
    const tf = state.frames[0] as { transfersLeft: number; turnNumber: number; phase: string };
    for (let i = 0; i < 80 && tf.phase !== "influence"; i++) {
      const dp = state.__engine.decision()!;
      runTrace(state.__engine, [[dp.seat, dp.options.find((o) => o.id === "end")?.id ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(tf.phase).toBe("influence");
    expect(tf.transfersLeft).toBe(Math.min(tf.turnNumber, 4) + 1);
  });
});

describe("Hellene Panhard — after her referendum fails, stun her", () => {
  it("is stunned when it fails", () => {
    const { state, engine } = politicalGame((s) => { give(find(s, "V1"), "Hellene Panhard (G7)"); });
    runTrace(engine, TO_POLLING);
    resolveReferendum(engine, state);
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ passed: false });
    const h = find(state, "V1");
    expect(h.counters?.["stun"] ?? 0).toBeGreaterThan(0);
    expect(h.locked).toBe(true);
  });
  it("is not stunned when it passes", () => {
    const { state, engine } = politicalGame((s) => { give(find(s, "V1"), "Hellene Panhard (G7)"); });
    runTrace(engine, TO_POLLING);
    runTrace(engine, [["Alice", "vote:V1:for"]]);
    resolveReferendum(engine, state);
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ passed: true });
    expect(find(state, "V1").counters?.["stun"] ?? 0).toBe(0);
  });
  it("is not stunned by a referendum someone else called", () => {
    const { state, engine } = politicalGame((s) => {
      s.seats[0]!.minions.push({ ...find(s, "V1"), id: "V9", name: "V9", attached: [], title: null });
      give(find(s, "V9"), "Hellene Panhard (G7)");
    });
    runTrace(engine, TO_POLLING);
    resolveReferendum(engine, state);
    expect(find(state, "V9").counters?.["stun"] ?? 0).toBe(0);
  });
});

describe("Mel — cannot block vampires with a city title", () => {
  function blockers(title: "prince" | "baron" | "archbishop" | "primogen" | null) {
    const { state, engine } = start("bleed", (s) => {
      actorOf(s).title = title;
      give(bobOf(s), "Mel, a Guerreira Vibrante (G6)");
    });
    const dp = seek(engine, (d) => d.seat === "Bob" && d.window === "action.effects");
    void state;
    return dp?.options.some((o) => o.id === `block:${bobOf(state).id}`) ?? false;
  }
  it.each(["prince", "baron", "archbishop"] as const)("cannot block a %s", (t) => {
    expect(blockers(t)).toBe(false);
  });
  it.each(["primogen", null] as const)("can block %s", (t) => {
    expect(blockers(t)).toBe(true);
  });
});

void makeMinion;
