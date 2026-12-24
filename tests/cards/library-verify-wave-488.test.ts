/**
 * Wave 488 — Foul Blood (100778).
 *
 * "Only usable if a vampire would successfully hunt. [qui] The acting vampire
 * gets -1 hunt and, after action resolution, takes 1 unpreventable
 * environmental damage. Lock this reacting vampire. [QUI] As above, but do not
 * lock this reacting vampire."
 * LSJ 20050720-2: a hunt is not successful if no blood is gained, even if the
 * hunt action is still successful.
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { mayAttemptBlock } from "../../src/engine/derived.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function pick(dp: DecisionPoint) {
  return dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
}
function game(level: "basic" | "superior" | "none", opts: { v1?: Partial<MinionState>; hand?: boolean } = {}) {
  const s = threeSeatGame();
  s.seats.forEach((x) => (x.hand = []));
  Object.assign(find(s, "V1"), { blood: 4, capacity: 8, disciplines: {}, ...opts.v1 });
  Object.assign(find(s, "M"), { blood: 6, capacity: 8, disciplines: level === "none" ? {} : { qui: level } });
  if (opts.hand !== false) s.seats[1]!.hand.push({ id: "fb1", name: "Foul Blood" });
  const e = new VtesEngine(s, testRegistry);
  runTrace(e, [["Alice", "hunt:V1"]]);
  return { s, e };
}
function offeredPlay(e: VtesEngine, mode = "basic"): string | undefined {
  for (let i = 0; i < 40; i++) {
    const dp = e.decision();
    if (!dp) return undefined;
    const hit = dp.options.find((o) => o.id.startsWith(`play:Foul Blood:${mode}`));
    if (hit) return hit.id;
    if (dp.window === "turn.minion" && dp.seat === "Alice" && i > 0) return undefined;
    e.choose(pick(dp).id);
  }
  return undefined;
}
function finish(e: VtesEngine) {
  for (let i = 0; i < 40; i++) {
    const dp = e.decision();
    if (!dp || (dp.window === "turn.minion" && dp.seat === "Alice")) return;
    e.choose(pick(dp).id);
  }
}

describe("Foul Blood (100778)", () => {
  it("CONTROL: without it the hunt gains 1 blood and nobody is damaged", () => {
    const { s, e } = game("none", { hand: false });
    finish(e);
    expect(find(s, "V1").blood).toBe(5);
  });

  it("[qui] -1 hunt (no blood gained), 1 environmental damage after resolution, reactor locked and pays 1 blood", () => {
    const { s, e } = game("basic");
    const id = offeredPlay(e);
    expect(id).toBeDefined();
    e.choose(id!);
    finish(e);
    expect(find(s, "V1").blood).toBe(3); // 4 + (1 - 1) - 1 damage
    expect(find(s, "M").locked).toBe(true);
    expect(find(s, "M").blood).toBe(5);
  });

  it("[QUI] as above but the reacting vampire is NOT locked", () => {
    const { s, e } = game("superior");
    const id = offeredPlay(e, "superior");
    expect(id).toBeDefined();
    e.choose(id!);
    finish(e);
    expect(find(s, "V1").blood).toBe(3);
    expect(find(s, "M").locked).toBe(false);
  });

  it("needs [qui]: not offered to a vampire without the discipline", () => {
    const { e } = game("none");
    expect(offeredPlay(e)).toBeUndefined();
  });

  it("LSJ 20050720-2: a hunt that gains no blood (disease counter) is not 'successful' — not offered", () => {
    const { e } = game("basic", { v1: { counters: { disease: 1 } } });
    expect(offeredPlay(e)).toBeUndefined();
  });
  it("only during a hunt: not offered on a bleed", () => {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    Object.assign(find(s, "M"), { blood: 6, capacity: 8, disciplines: { qui: "basic" } });
    s.seats[1]!.hand.push({ id: "fb1", name: "Foul Blood" });
    const e = new VtesEngine(s, testRegistry);
    const bleed = e.decision()!.options.find((o) => o.id.startsWith("bleed:"))!;
    runTrace(e, [["Alice", bleed.id]]);
    expect(offeredPlay(e)).toBeUndefined();
  });
});

describe("Force of Personality (100758) — 'Non-zombie allies cannot block this action'", () => {
  function fop(play: boolean) {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    Object.assign(find(s, "V1"), { blood: 4, capacity: 8, disciplines: { pre: "superior" } });
    s.seats[0]!.hand.push({ id: "fp1", name: "Force of Personality" });
    const mk = (id: string, tags: string[]): MinionState => {
      const m = makeMinion(id, "Bob", { kind: "ally", blood: 2, capacity: 3 });
      m.attached.push({ card: { id, name: id }, locked: false, controller: "Bob", usedThisPhase: false, statics: {}, tags });
      return m;
    };
    s.seats[1]!.minions.push(mk("PLAIN", []), mk("ZOMBIE", ["zombie"]));
    Object.assign(find(s, "M"), { blood: 2 });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "hunt:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const opt = e.decision()!.options.find((o) => o.id.startsWith("play:Force of Personality:superior"));
    expect(opt).toBeDefined(); // ANK 20190425: offered as the action is announced
    if (play) runTrace(e, [["Alice", opt!.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    else runTrace(e, [["Alice", "pass"]]);
    return { s, e };
  }
  const blocks = (e: VtesEngine) => e.decision()!.options.filter((o) => o.id.startsWith("block:")).map((o) => o.id);

  it("CONTROL: unplayed, plain ally, zombie ally and vampire may all attempt a block", () => {
    const { e } = fop(false);
    expect(e.decision()!.seat).toBe("Bob");
    expect(blocks(e)).toEqual(expect.arrayContaining(["block:PLAIN", "block:ZOMBIE", "block:M"]));
  });

  it("plain ally cannot block, zombie ally still can, vampire can and pays 1 blood", () => {
    const { s, e } = fop(true);
    expect(e.decision()!.seat).toBe("Bob");
    expect(blocks(e)).not.toContain("block:PLAIN");
    expect(blocks(e)).toContain("block:ZOMBIE");
    expect(blocks(e)).toContain("block:M");
    runTrace(e, [["Bob", "block:M"]]);
    expect(find(s, "M").blood).toBe(1);
  });

  it("ANK 20190425: NOT usable once blocking has begun (control: offered at announcement above)", () => {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    Object.assign(find(s, "V1"), { blood: 4, capacity: 8, disciplines: { pre: "superior" } });
    s.seats[0]!.hand.push({ id: "fp1", name: "Force of Personality" });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "hunt:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    let seen = false;
    for (let i = 0; i < 30; i++) {
      const d = e.decision();
      if (!d) break;
      if (d.options.some((o) => o.id.startsWith("play:Force of Personality:superior"))) seen = true;
      e.choose(pick(d).id);
    }
    expect(seen).toBe(false);
  });

  // ANK 20190425: the card is usable only as the action is announced (usable: onlyAsAnnounced).
  // ANK 20181208: not applicable — "replace the action card (if any)": Force of Personality is
  // played as a modifier on the hunt, which has no action card to replace.
});

describe("Force of Personality (100758) — [pre] combat strike: combat ends", () => {
  function combatGame(pre: boolean) {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    Object.assign(find(s, "M"), { blood: 3, capacity: 5, disciplines: pre ? { pre: "basic" } : {} });
    s.seats[1]!.hand.push({ id: "fp2", name: "Force of Personality" });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"],
    ]);
    return { s, e };
  }
  it("strike: combat ends, paying 1 blood", () => {
    const { s, e } = combatGame(true);
    const opt = e.decision()!.options.find((o) => o.id.startsWith("play:Force of Personality:basic"));
    expect(opt).toBeDefined();
    runTrace(e, [["Bob", opt!.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(s.eventLog.some((x) => x.type === "CombatEnded")).toBe(true);
    expect(find(s, "M").blood).toBe(2);
  });
  it("NEGATIVE: without [pre] the strike is not offered", () => {
    const { e } = combatGame(false);
    expect(e.decision()!.options.some((o) => o.id.startsWith("play:Force of Personality"))).toBe(false);
  });
});
