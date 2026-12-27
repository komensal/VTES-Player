/** Iara: lock to give a blocking minion -1 intercept; if the action is blocked, Iara (not the actor) fights the blocker. */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Iara";
const A = `ability:${N}:iara:redirect`;
function table(wIntercept: number, controller: "Alice" | "Bob" = "Alice") {
  const s: GameState = threeSeatGame();
  const stats = testRegistry[N]!.allyEntry!(null);
  const iara = makeAlly("iara", controller, stats.life, { strength: stats.strength, bleedAmount: stats.bleed, name: N });
  iara.attached.push({ card: { id: "iara", name: N }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  s.seats.find((x) => x.id === controller)!.minions.push(iara);
  Object.assign(s.seats[0]!.minions[0]!, { blood: 5, capacity: 6 });
  if (wIntercept > 0) s.seats[1]!.minions[0]!.attached.push({ card: { id: "ic", name: "Intercept Mark" }, locked: false, usedThisPhase: false, statics: { intercept: wIntercept }, tags: [] });
  return { s, e: new VtesEngine(s, testRegistry) };
}
function run(e: VtesEngine, use: boolean) {
  runTrace(e, [["Alice", "bleed:V1"]]);
  let used = false, offered = false;
  for (let i = 0; i < 40; i++) {
    const dp = e.decision(); if (!dp) break;
    const d = dp.seat === "Alice" ? dp.options.find((o) => o.id === A) : undefined;
    if (d) offered = true;
    if (d && use && !used) { used = true; runTrace(e, [["Alice", d.id]]); continue; }
    const blk = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:W") : undefined;
    runTrace(e, [[dp.seat, (blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    if (e.state.frames.some((f) => f.kind === "combat")) break;
  }
  return { used, offered };
}
describe(N, () => {
  it("when blocked, Iara enters combat with the blocker instead of the actor, after locking and giving -1 intercept", () => {
    const { s, e } = table(2);
    const r = run(e, true);
    expect(r.used).toBe(true);
    const cf = s.frames.find((f) => f.kind === "combat") as { acting: string; opposing: string } | undefined;
    expect(cf).toMatchObject({ acting: "iara", opposing: "W" });
    expect(s.seats[0]!.minions.find((m) => m.id === "iara")!.locked).toBe(true);
    expect(s.eventLog.find((x) => x.type === "InterceptModified" && x.source === N)).toMatchObject({ delta: -1, minion: "W" });
  });
  it("without Iara's lock, the block is the ordinary actor-vs-blocker combat", () => {
    const { s, e } = table(2);
    run(e, false);
    const cf = s.frames.find((f) => f.kind === "combat") as { acting: string; opposing: string } | undefined;
    expect(cf).toMatchObject({ acting: "V1", opposing: "W" });
  });
  it("if -1 intercept makes the block fail there is no combat at all", () => {
    const { s, e } = table(1); // intercept 1 vs stealth 1 would block; 0 vs 1 fails
    s.seats[0]!.minions[0]!.attached.push({ card: { id: "stl", name: "Stealth Mark" }, locked: false, usedThisPhase: false, statics: { stealth: 1 }, tags: [] });
    const r = run(e, true);
    expect(r.used).toBe(true);
    expect(s.frames.some((f) => f.kind === "combat")).toBe(false);
  });
  it("negative: Iara is not offered to the other Methuselah or when Iara is locked", () => {
    const bobs = table(2, "Bob");
    expect(run(bobs.e, true).offered).toBe(false);
    const lk = table(2);
    lk.s.seats[0]!.minions.find((m) => m.id === "iara")!.locked = true;
    expect(run(lk.e, true).offered).toBe(false);
  });
});
