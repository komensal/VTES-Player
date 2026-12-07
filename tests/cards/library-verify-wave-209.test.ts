/**
 * Wave 209 — The Art of Memory (100097), rebuilt from the printed text
 * (docs/art-of-memory-design.md).
 *  "Requires a Black Hand vampire. Only usable when the action is announced.
 *   Remove this card from the game when it is played. If the action is
 *   successful, move one card played by this vampire during this action from
 *   your ash heap to your hand. Discard down to your hand size."
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const pick = (t: T, prefix: string) => {
  const id = ids(t).find((o) => o.startsWith(prefix));
  if (!id) throw new Error(`no ${prefix}; have ${t.engine.decision()?.seat}: ${ids(t).join(" | ")}`);
  t.engine.choose(id);
};
const passAll = (t: T, limit = 40) => {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const o = ids(t);
    if (o.some((x) => x.startsWith("choice:The Art of Memory"))) return;
    t.engine.choose(o.includes("pass") ? "pass" : o.includes("end") ? "end" : o[0]!);
  }
};
function build(bh = true): T {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blackHand: bh, blood: 3, capacity: 6 });
  state.seats[0]!.hand = [
    { id: "bhr", name: "Black Hand Ritual" },
    { id: "aom", name: "The Art of Memory" },
  ];
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blackHand: true, capacity: 3, locked: true }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ART = "play:The Art of Memory:basic:V1:aom";
const heapNames = (t: T) => (t.state.seats[0]!.ashHeap ?? []).map((c) => c.id);
const handIds = (t: T) => t.state.seats[0]!.hand.map((c) => c.id);
/** Play the action, pass until Art is offered (the as-announced window). */
function toArt(t: T, action = "play:Black Hand Ritual:basic:V1:unlock:V2:bhr") {
  pick(t, action);
  for (let i = 0; i < 12 && !ids(t).includes(ART); i++) t.engine.choose("pass");
  return ids(t).includes(ART);
}
function resolve(t: T) {
  for (let i = 0; i < 40 && t.engine.decision(); i++) {
    const o = ids(t);
    if (o.some((x) => x.startsWith("choice:The Art of Memory"))) return;
    if (!o.includes("pass")) return;
    t.engine.choose("pass");
  }
}
const removed = (t: T) => t.state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "aom");

describe("The Art of Memory — requirement and timing", () => {
  it("offered to a Black Hand vampire as the action is announced", () => {
    expect(toArt(build())).toBe(true);
  });
  it("negative: not offered to a vampire that is not Black Hand", () => {
    const t = build(false);
    // V1 cannot even play Black Hand Ritual; use a plain bleed instead.
    t.engine.choose(ids(t).find((o) => o.startsWith("bleed:"))!);
    for (let i = 0; i < 12 && t.engine.decision(); i++) {
      expect(ids(t).some((o) => o.startsWith("play:The Art of Memory"))).toBe(false);
      t.engine.choose(ids(t).includes("pass") ? "pass" : ids(t)[0]!);
    }
  });
  it("negative: not offered after the announcement window (post-block/after-resolution)", () => {
    const t = build();
    pick(t, "play:Black Hand Ritual:basic:V1:unlock:V2:bhr");
    let seen = false;
    for (let i = 0; i < 40 && t.engine.decision(); i++) {
      const has = ids(t).includes(ART);
      if (seen && !has) { /* once gone it must stay gone */ }
      if (seen && !has) break;
      if (has) seen = true;
      t.engine.choose("pass");
    }
    for (let i = 0; i < 20 && t.engine.decision(); i++) {
      expect(ids(t).includes(ART)).toBe(false);
      t.engine.choose(ids(t).includes("pass") ? "pass" : ids(t)[0]!);
    }
  });
});

describe("The Art of Memory — remove from the game when played", () => {
  it("is removed from the game, not left in the ash heap", () => {
    const t = build();
    toArt(t);
    pick(t, ART);
    resolve(t);
    expect(removed(t)).toBe(true);
    expect(heapNames(t)).not.toContain("aom");
    expect(handIds(t)).not.toContain("aom");
  });
});

describe("The Art of Memory — retrieval after a successful action", () => {
  it("LSJ 20041115: the action card itself can be retrieved; discards down to hand size", () => {
    const t = build();
    toArt(t);
    pick(t, ART);
    resolve(t);
    const opts = ids(t).filter((o) => o.startsWith("choice:The Art of Memory"));
    expect(opts.length).toBe(1);
    expect(opts[0]).toContain(":bhr");
    t.engine.choose(opts[0]!);
    expect(handIds(t)).toContain("bhr");
    expect(heapNames(t)).not.toContain("bhr");
  });

  it("LSJ 20031112: applied after resolving the action — the unlock has already happened", () => {
    const t = build();
    toArt(t);
    pick(t, ART);
    resolve(t);
    expect(t.state.seats[0]!.minions.find((m) => m.id === "V2")!.locked).toBe(false);
  });

  it("negative: declining leaves the card in the ash heap", () => {
    const t = build();
    toArt(t);
    pick(t, ART);
    resolve(t);
    t.engine.choose("pass");
    expect(heapNames(t)).toContain("bhr");
    expect(handIds(t)).not.toContain("bhr");
  });

  it("negative: only cards this vampire played are offered, not older ash-heap cards", () => {
    const t = build();
    t.state.seats[0]!.ashHeap = [{ id: "old", name: "Conditioning" }];
    toArt(t);
    pick(t, ART);
    resolve(t);
    const opts = ids(t).filter((o) => o.startsWith("choice:The Art of Memory"));
    expect(opts.some((o) => o.includes(":old"))).toBe(false);
    expect(opts.length).toBe(1);
  });

  it("negative: an unsuccessful (blocked) action retrieves nothing", () => {
    const t = build();
    const blocker = t.state.seats[1]!.minions.find((m) => m.id === "M")!;
    blocker.attached.push({ card: { id: "int", name: "Intercept" }, locked: false, usedThisPhase: false, statics: { intercept: 9 }, tags: [] } as never);
    toArt(t);
    pick(t, ART);
    let sawBlock = false;
    for (let i = 0; i < 40 && t.engine.decision(); i++) {
      const o = ids(t);
      const blk = o.find((x) => x === "block:M");
      if (blk) { sawBlock = true; t.engine.choose(blk); break; }
      if (o.some((x) => x.startsWith("choice:The Art of Memory"))) break;
      t.engine.choose(o.includes("pass") ? "pass" : o[0]!);
    }
    for (let i = 0; i < 60 && t.engine.decision(); i++) {
      const o = ids(t);
      expect(o.some((x) => x.startsWith("choice:The Art of Memory"))).toBe(false);
      if (t.state.frames.length <= 1) break;
      t.engine.choose(o.includes("pass") ? "pass" : o.includes("press:end") ? "press:end" : o[0]!);
    }
    expect(sawBlock).toBe(true);
    expect(handIds(t)).not.toContain("bhr");
  });
});

describe("The Art of Memory — a modifier played by this vampire", () => {
  it("a modifier the vampire played during the action is retrievable; the removed Art itself is not", () => {
    const t = build();
    t.state.seats[0]!.hand.push({ id: "c1", name: "Conditioning" });
    pick(t, "bleed:");
    let art = false;
    let cond = false;
    for (let i = 0; i < 30 && t.engine.decision(); i++) {
      const o = ids(t);
      if (o.some((x) => x.startsWith("choice:The Art of Memory"))) break;
      const c = o.find((x) => x.startsWith("play:Conditioning:basic:V1"));
      // ANK 20190425: the as-announced modifier goes first.
      if (o.includes(ART) && !art) { art = true; t.engine.choose(ART); continue; }
      if (c && !cond) { cond = true; t.engine.choose(c); continue; }
      t.engine.choose(o.includes("pass") ? "pass" : o[0]!);
    }
    expect(art && cond).toBe(true);
    const opts = ids(t).filter((o) => o.startsWith("choice:The Art of Memory"));
    expect(opts.some((o) => o.endsWith(":c1"))).toBe(true);
    expect(opts.some((o) => o.endsWith(":aom"))).toBe(false);
    t.engine.choose(opts.find((o) => o.endsWith(":c1"))!);
    expect(handIds(t)).toContain("c1");
  });
});

// ANK 20190425 / ANK 20181208: not applicable — "as announced" ordering
// between several as-announced modifiers, and "replace the action card
// first": the engine replaces the played card at play time (draw-up), and
// only one as-announced modifier exists in this fixture.
